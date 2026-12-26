// Домен заказов. Все изменения состояния — условные UPDATE (WHERE status = $from) в serializable-транзакциях (db.tx).
// Побочные эффекты (письма, Т-Банк, Яндекс Доставка) — только после коммита транзакции и только в той ветке, которая перевела статус.
const db = require('./ydb'); const ext = require('./ext'); const mail = require('./mail'); const s3 = require('./s3'); const ticket = require('./ticket'); const markpool = require('./markpool');
const { HttpError, envInt, randomKey, validPhone, validEmail, validName } = require('./util');
const ENV = process.env;
const QTY_MAX = 5;

const parseJson = (s, def) => { try { return s == null || s === '' ? def : JSON.parse(s); } catch (_) { return def; } };
const asArr = x => Array.isArray(x) ? x : [];
const asDims = d => { const n = k => Number(d && d[k]); return (d && typeof d === 'object' && [n('x'), n('y'), n('z')].every(v => Number.isFinite(v) && v > 0)) ? { x: n('x'), y: n('y'), z: n('z') } : { x: 30, y: 20, z: 3 }; };
// book — книга: для заказа обычная вещь (адрес, доставка, предзаказ), но показывается в /products/, а не в мерче.
const KINDS = ['physical', 'digital', 'event', 'diploma', 'book'];
// kind: NULL/пусто у старых товаров = physical. has_file — наружу вместо file_key (ключ архива публично не отдаём).
const parseProduct = p => p && ({ ...p, images: asArr(parseJson(p.images, [])), dims_cm: asDims(parseJson(p.dims_cm, null)), sizes: asArr(parseJson(p.sizes, [])),
  kind: KINDS.includes(p.kind) ? p.kind : 'physical', file_key: p.file_key || '', has_file: !!p.file_key, marked: !!p.marked, stock_pool: p.stock_pool || '',
  // Бесплатный период: до free_until отдаётся free_file_key (версия «с объявлением»). free_active считает сервер — таймер на странице лишь показывает.
  free_file_key: p.free_file_key || '', has_free_file: !!p.free_file_key, free_until: p.free_until || '',
  free_active: !!p.free_file_key && !!p.free_until && Date.parse(p.free_until) > Date.now(),
  event_at: p.event_at || '', venue: p.venue || '', age_mark: p.age_mark || '', ...preorderWindow(p) });
// Базовый размер из ключа варианта: «Каберне / L» → «L», «Чёрный / S» → «S», «M» → «M».
// Для товаров на общем пуле заготовок (stock_pool) остатки/резервы и КИЗ живут в пуле по базовому размеру.
const baseSize = s => (String(s || '').includes(' / ') ? String(s).split(' / ').pop().trim() : String(s || ''));
const stockKey = (pool, productId, size) => pool ? { pid: pool, size: baseSize(size) } : { pid: productId, size };
// Срок предзаказа: PREORDER_UNTIL = 'товар@ISO;…' (в настройках функции). После срока сервер считает предзаказ закрытым —
// таймер на карточке только показывает. Админка правит товар по сырой строке из БД, флаг preorder_allowed там не трогается.
const preorderUntil = () => Object.fromEntries(String(ENV.PREORDER_UNTIL || '').split(';').map(x => x.trim().split('@')).filter(a => a.length === 2 && a[0] && Number.isFinite(Date.parse(a[1]))));
function preorderWindow(p) {
  const until = preorderUntil()[p.id] || '';
  if (!until || !p.preorder_allowed) return { preorder_until: '' };
  const open = Date.parse(until) > Date.now();
  return { preorder_until: new Date(until).toISOString(), preorder_allowed: open, preorder_closed: !open };
}
// Цифровой заказ помечается delivery_mode = 'none' в самой строке заказа: releaseNew/confirmPaid/cancel решают по заказу,
// не завися от того, что админ позже поменяет kind у товара.
const isDigital = o => !!o && o.delivery_mode === 'none';
// Билет на мероприятие: delivery_mode = 'event'. Места — variants(size='-'): резерв/списание как у мерча «в наличии», предзаказа нет.
const isEvent = o => !!o && o.delivery_mode === 'event';
// Шуточный «практикум»: delivery_mode = 'diploma'. Ни вариантов, ни резерва, ни архива — после оплаты только диплом-картинка на странице заказа.
const isDiploma = o => !!o && o.delivery_mode === 'diploma';
// Заказ без складских вариантов: резерв не ставится и не снимается, остаток не списывается.
const noStock = o => isDigital(o) || isDiploma(o);
const orderKind = o => isDigital(o) ? 'digital' : isEvent(o) ? 'event' : isDiploma(o) ? 'diploma' : 'physical';
// Продажа открыта, пока не наступило начало и есть свободные места (left = stock - reserved). Время решает сервер.
const eventInfo = (p, vs) => { const v = (vs || []).find(x => x.size === '-'); const left = v ? Math.max(0, v.stock - v.reserved) : 0;
  return { event_at: p.event_at, venue: p.venue, age_mark: p.age_mark, left, sales_open: !!p.event_at && Date.parse(p.event_at) > Date.now() && left > 0 }; };
const DL_STATUSES = ['paid', 'done'];
// Спеццена на билеты по секретной ссылке (вместо промокода). PROMO_CODES = 'код:товар:цена:лимит;…' — только в настройках функции, не в git.
// Лимит — билетов на код за всё время: считаются заказы, кроме отменённых и истёкших (возврат освобождает места по коду). Места вечера — общие.
const promos = () => Object.fromEntries(String(ENV.PROMO_CODES || '').split(';').map(x => x.trim().split(':')).filter(a => a.length === 4 && a[0])
  .map(([code, product, price, limit]) => [code, { product, price: parseInt(price, 10), limit: parseInt(limit, 10) }]).filter(([, v]) => v.price > 0 && v.limit > 0));
const findPromo = (code, productId) => { const v = code ? promos()[String(code)] : null; return v && v.product === productId ? v : null; };
const PROMO_USED_SQL = `DECLARE $c AS Utf8; SELECT CAST(COALESCE(SUM(qty), 0) AS Int32) AS n FROM orders WHERE promo = $c AND status != 'cancelled'u AND status != 'expired'u;`;
const promoUsed = async (run, code) => { const [[r]] = await run(PROMO_USED_SQL, { $c: db.V.s(code) }); return Number((r && r.n) || 0); };
const withUrls = p => p && ({ ...p, image_urls: p.images.map(k => s3.publicUrl(k)) });
const bySizeOrder = sizes => (a, b) => sizes.indexOf(a.size) - sizes.indexOf(b.size);

// ---------- каталог ----------
// kind: 'physical' (витрина мерча, по умолчанию) | 'digital' (/products/: цифровые товары, мероприятия, практикумы и книги).
async function catalog(kind = 'physical') {
  const [ps, vs] = await db.query(`SELECT * FROM products WHERE active = true ORDER BY sort, id; SELECT * FROM variants;`);
  const byP = {}, byPool = {};
  for (const v of vs) {
    (byP[v.product_id] = byP[v.product_id] || []).push({ size: v.size, available: Math.max(0, v.stock - v.reserved), preorder_count: v.preorder_count });
    (byPool[v.product_id] = byPool[v.product_id] || {})[v.size] = Math.max(0, v.stock - v.reserved);
  }
  const inSection = p => kind === 'digital' ? ['digital', 'event', 'diploma', 'book'].includes(p.kind) : p.kind === kind;
  return ps.map(parseProduct).filter(inSection).map(withUrls).map(p => {
    const own = byP[p.id] || [];
    const pool = p.stock_pool ? (byPool[p.stock_pool] || {}) : null;
    const variants = (pool ? own.map(v => ({ ...v, available: pool[baseSize(v.size)] || 0 })) : own).sort(bySizeOrder(p.sizes));
    return {
      id: p.id, kind: p.kind, has_file: p.has_file, free_active: p.free_active, free_until: p.free_active ? p.free_until : '', title: p.title, price: p.price, image_urls: p.image_urls, sizes: p.sizes,
      preorder_allowed: p.preorder_allowed, preorder_ship_by: p.preorder_ship_by, preorder_until: p.preorder_until, preorder_closed: !!p.preorder_closed,
      variants,
      ...(p.kind === 'event' ? eventInfo(p, vs.filter(v => v.product_id === p.id)) : {}),
    };
  });
}

async function getProduct(id, { admin = false, promo = '' } = {}) {
  const [[p], vs] = await db.query(`DECLARE $id AS Utf8; SELECT * FROM products WHERE id = $id; SELECT * FROM variants WHERE product_id = $id;`, { $id: db.V.s(id) });
  if (!p || (!admin && !p.active)) return null;
  const prod = withUrls(parseProduct(p));
  if (!admin) { delete prod.file_key; delete prod.free_file_key; if (!prod.free_active) prod.free_until = ''; }
  let poolMap = null;
  if (prod.stock_pool) {
    const [pvs] = await db.query(`DECLARE $p AS Utf8; SELECT size, stock, reserved FROM variants WHERE product_id = $p;`, { $p: db.V.s(prod.stock_pool) });
    poolMap = Object.fromEntries(pvs.map(v => [v.size, v]));
  }
  prod.variants = vs.map(v => {
    const pv = poolMap ? (poolMap[baseSize(v.size)] || { stock: 0, reserved: 0 }) : v;
    return { size: v.size, stock: pv.stock, reserved: pv.reserved, available: Math.max(0, pv.stock - pv.reserved), preorder_count: v.preorder_count };
  }).sort(bySizeOrder(prod.sizes));
  if (prod.kind === 'event') Object.assign(prod, eventInfo(prod, vs), { qty_max: QTY_MAX });
  // Секретная ссылка: цена по коду и сколько билетов по нему ещё можно купить. Неверный код — обычная карточка (promo_invalid).
  const pr = prod.kind === 'event' && promo ? findPromo(promo, prod.id) : null;
  if (pr) { prod.promo = { price: pr.price, left: Math.max(0, pr.limit - await promoUsed(db.query, String(promo))), regular_price: prod.price }; prod.price = pr.price; }
  else if (promo) prod.promo_invalid = true;
  return prod;
}

// ---------- создание заказа ----------
function validate(i) {
  const bad = f => { throw new HttpError(400, 'validation', { field: f }); };
  const name = validName(i.name) || bad('name'); const phone = validPhone(i.phone) || bad('phone'); const email = validEmail(i.email) || bad('email');
  const qty = parseInt(i.qty, 10); if (!(qty >= 1 && qty <= QTY_MAX)) bad('qty');
  if (i.offer !== true && i.offer !== 'true') bad('offer');
  if (i.consent !== true && i.consent !== 'true') bad('consent');
  const size = String(i.size || '-');
  const off = ext.yd.mode() === 'off';
  const address_text = off ? String(i.address_text || '').trim() : ''; if (off && address_text.length < 10) bad('address_text');
  const pvz_id = off ? '' : String(i.pvz_id || ''); if (!off && !pvz_id) bad('pvz_id');
  return { name, phone, email, qty, size, address_text, pvz_id, pvz_address: off ? '' : String(i.pvz_address || '').slice(0, 300), inscription: '', addr: '' };
}

// Книга (предзаказ): отправка через месяцы, к тому времени Яндекс Доставка уже подключится, а ПВЗ за это время могут закрыться.
// YD_MODE test/prod: покупатель выбирает ПВЗ на сайте, доставка считается Яндексом и оплачивается вместе с книгой (delivery_mode 'yandex');
// заявка в Яндексе для предзаказа создаётся не при оплате, а кнопкой в админке, когда книга готова (afterPaid её пропускает).
// YD_MODE off: доставку не берём (BOOK_DELIVERY, по умолчанию 0), ПВЗ подбирается перед отправкой по адресу.
// Адрес хранится по частям под API Яндекса (request/create):
// ФИО раздельно (first_name/last_name/patronymic), full_address = «Россия, город, улица, д. N» без индекса и квартиры, квартира — room,
// подъезд/этаж/домофон — comment. pref всегда pvz: пункт выдачи рядом с этим адресом (подбирается при отправке).
const INSCRIPTION_MAX = 500;
function validateBook(i, yd) {
  const bad = f => { throw new HttpError(400, 'validation', { field: f }); };
  const t = (k, max) => String(i[k] || '').trim().replace(/\s+/g, ' ').slice(0, max);
  const last_name = t('last_name', 60), first_name = t('first_name', 60), middle_name = t('middle_name', 60);
  if (last_name.length < 2) bad('last_name'); if (first_name.length < 2) bad('first_name');
  const phone = validPhone(i.phone) || bad('phone'); const email = validEmail(i.email) || bad('email');
  const qty = parseInt(i.qty, 10); if (!(qty >= 1 && qty <= QTY_MAX)) bad('qty');
  if (i.offer !== true && i.offer !== 'true') bad('offer');
  if (i.consent !== true && i.consent !== 'true') bad('consent');
  const addr = { pref: 'pvz', zip: t('zip', 6), region: t('region', 100), city: t('city', 100), street: t('street', 150), house: t('house', 30), flat: t('flat', 20), comment: t('addr_comment', 300) };
  if (yd) {
    const pvz_id = t('pvz_id', 80), pvz_address = t('pvz_address', 300); if (!pvz_id) bad('pvz_id');
    const inscription = String(i.inscription || '').trim().slice(0, INSCRIPTION_MAX);
    return { name: [last_name, first_name, middle_name].filter(Boolean).join(' '), phone, email, qty, size: '-', address_text: '', pvz_id, pvz_address, inscription,
      addr: JSON.stringify({ last_name, first_name, middle_name, phone_yd: phone.replace(/^\+/, ''), pref: 'pvz', city: addr.city, pvz_id, pvz_address }) };
  }
  if (addr.zip && !/^\d{6}$/.test(addr.zip)) bad('zip'); if (addr.city.length < 2) bad('city'); if (addr.street.length < 2) bad('street'); if (!addr.house) bad('house');
  addr.full_address = ['Россия', addr.region, addr.city, addr.street, 'д. ' + addr.house.replace(/^д\.?\s*/i, '')].filter(Boolean).join(', ');
  const address_text = (addr.pref === 'pvz' ? 'ПВЗ рядом с: ' : '') + [addr.zip, addr.full_address.replace(/^Россия, /, ''), addr.flat && 'кв. ' + addr.flat].filter(Boolean).join(', ') + (addr.comment ? ` (${addr.comment})` : '');
  const inscription = String(i.inscription || '').trim().slice(0, INSCRIPTION_MAX);
  return { name: [last_name, first_name, middle_name].filter(Boolean).join(' '), phone, email, qty, size: '-', address_text, pvz_id: '', pvz_address: '',
    inscription, addr: JSON.stringify({ last_name, first_name, middle_name, phone_yd: phone.replace(/^\+/, ''), ...addr }) };
}

async function createOrder(input) {
  await gc();
  const found = await getProduct(String(input.product_id || ''), { admin: true });
  const product = found && found.active ? found : null;
  if (found && found.kind === 'digital') { if (!product) throw new HttpError(404, 'no_product'); if (product.free_active) throw new HttpError(409, 'free_now'); return createDigitalOrder(input, product); } // во время акции платить не за что
  if (found && found.kind === 'event') { if (!product) throw new HttpError(404, 'no_product'); return createEventOrder(input, product); }
  if (found && found.kind === 'diploma') { if (!product) throw new HttpError(404, 'no_product'); return createDiplomaOrder(input, product); }
  const book = !!found && found.kind === 'book';
  const bookYd = book && ext.yd.mode() !== 'off';
  const v = book ? validateBook(input, bookYd) : validate(input);
  if (!product) throw new HttpError(404, 'no_product');
  if (!(product.sizes.length ? product.sizes.includes(v.size) : v.size === '-')) throw new HttpError(400, 'validation', { field: 'size' });
  const delivery = book && !bookYd ? { price_rub: envInt('BOOK_DELIVERY', 0), days: 0 } : await ext.yd.quote({ pvz_id: v.pvz_id, weight_g: product.weight_g, dims_cm: product.dims_cm, qty: v.qty });
  const price_delivery = delivery.price_rub, total = product.price * v.qty + price_delivery;
  const k = randomKey();
  const ydMode = book && !bookYd ? 'off' : ext.yd.mode();

  // Резерв + номер + запись заказа — одна транзакция; конфликт по variants/counters → tx() повторяет целиком.
  const { id, is_preorder } = await db.tx(async run => {
    const pool = product.stock_pool || '';
    const sk = stockKey(pool, product.id, v.size);
    const [[var_]] = await run(`DECLARE $p AS Utf8; DECLARE $s AS Utf8; SELECT stock, reserved, preorder_count FROM variants WHERE product_id = $p AND size = $s;`, { $p: db.V.s(sk.pid), $s: db.V.s(sk.size) });
    if (!var_) throw new HttpError(404, 'no_variant');
    const available = var_.stock - var_.reserved;
    let is_preorder = false, orderPool = '';
    if (available >= v.qty) {
      await run(`DECLARE $p AS Utf8; DECLARE $s AS Utf8; DECLARE $q AS Int32; UPDATE variants SET reserved = reserved + $q WHERE product_id = $p AND size = $s;`, { $p: db.V.s(sk.pid), $s: db.V.s(sk.size), $q: db.V.i(v.qty) });
      orderPool = pool;
    } else {
      let preCount = var_.preorder_count;
      if (pool) {
        const [[own]] = await run(`DECLARE $p AS Utf8; DECLARE $s AS Utf8; SELECT preorder_count FROM variants WHERE product_id = $p AND size = $s;`, { $p: db.V.s(product.id), $s: db.V.s(v.size) });
        preCount = own ? own.preorder_count : 0;
      }
      if (available <= 0 && product.preorder_allowed && preCount + v.qty <= envInt(book ? 'BOOK_PREORDER_MAX' : 'PREORDER_MAX', book ? 1000 : 20)) {
        is_preorder = true;
      } else throw new HttpError(409, 'sold_out');
    }
    const [[c]] = await run(`SELECT value FROM counters WHERE name = 'order'u;`);
    const n = (c ? c.value : 0) + 1;
    await run(`DECLARE $n AS Int32; UPSERT INTO counters (name, value) VALUES ('order'u, $n);`, { $n: db.V.i(n) });
    const id = 'M-' + String(n).padStart(6, '0');
    await run(`DECLARE $id AS Utf8; DECLARE $k AS Utf8; DECLARE $p AS Utf8; DECLARE $s AS Utf8; DECLARE $q AS Int32; DECLARE $pre AS Bool; DECLARE $pp AS Bool; DECLARE $sp AS Utf8;
      DECLARE $pi AS Int32; DECLARE $pd AS Int32; DECLARE $t AS Int32; DECLARE $n AS Utf8; DECLARE $ph AS Utf8; DECLARE $e AS Utf8;
      DECLARE $addr AS Utf8; DECLARE $pvz AS Utf8; DECLARE $pvza AS Utf8; DECLARE $dm AS Utf8; DECLARE $ydenv AS Utf8; DECLARE $days AS Int32;
      DECLARE $ins AS Utf8; DECLARE $ad AS Utf8;
      UPSERT INTO orders (id, k, created_at, updated_at, status, product_id, size, qty, is_preorder, price_item, price_delivery, total,
        customer_name, customer_phone, customer_email, address_text, pvz_id, pvz_address, delivery_mode, yd_env, delivery_days,
        yd_request_id, yd_track_url, yd_error, tb_payment_id, tb_payment_url, tb_refund_id, mail_error, consent_at, admin_note, inscription, addr, prepay_receipt, stock_pool)
      VALUES ($id, $k, CurrentUtcTimestamp(), CurrentUtcTimestamp(), 'new'u, $p, $s, $q, $pre, $pi, $pd, $t, $n, $ph, $e, $addr, $pvz, $pvza, $dm, $ydenv, $days,
        ''u, ''u, ''u, ''u, ''u, ''u, ''u, CurrentUtcTimestamp(), ''u, $ins, $ad, $pp, $sp);`,
      { $id: db.V.s(id), $k: db.V.s(k), $p: db.V.s(product.id), $s: db.V.s(v.size), $q: db.V.i(v.qty), $pre: db.V.b(is_preorder), $pp: db.V.b(is_preorder || product.marked), $sp: db.V.s(orderPool), $pi: db.V.i(product.price), $pd: db.V.i(price_delivery), $t: db.V.i(total),
        $n: db.V.s(v.name), $ph: db.V.s(v.phone), $e: db.V.s(v.email), $addr: db.V.s(v.address_text), $pvz: db.V.s(v.pvz_id), $pvza: db.V.s(v.pvz_address),
        $dm: db.V.s(ydMode === 'off' ? 'flat' : 'yandex'), $ydenv: db.V.s(ydMode), $days: db.V.i(delivery.days || 0), $ins: db.V.s(v.inscription), $ad: db.V.s(v.addr) });
    return { id, is_preorder };
  });

  const due = new Date(Date.now() + envInt('RESERVE_MIN', 20) * 60000);
  const itemName = `${product.title}${v.size !== '-' ? ' ' + v.size : ''}`;
  let pay;
  try {
    pay = await ext.tbank.init({
      orderId: id, amountRub: total, description: `Заказ ${id}: ${itemName} × ${v.qty}`, email: v.email, dueDate: due,
      // Предзаказ или товар с маркировкой (код известен только при сборке) — «предоплата 100%», при отправке — закрывающий чек.
      receiptItems: [{ name: itemName, price_rub: product.price, qty: v.qty, object: 'commodity', method: is_preorder || product.marked ? 'full_prepayment' : 'full_payment' },
        ...(price_delivery > 0 ? [{ name: 'Доставка', price_rub: price_delivery, qty: 1, object: 'service', method: 'full_payment' }] : [])],
      successUrl: `${ENV.SELF_URL}?a=success&id=${id}&k=${k}`, failUrl: `${ENV.SITE}/merch/order/?id=${id}&k=${k}&fail=1`, notifyUrl: `${ENV.SELF_URL}?a=notify`,
    });
  } catch (e) {
    console.error('init failed', id, e.message);
    await releaseNew(id, 'cancelled');
    throw new HttpError(502, 'payment_init');
  }
  await db.query(`DECLARE $id AS Utf8; DECLARE $pid AS Utf8; DECLARE $url AS Utf8; UPDATE orders SET tb_payment_id = $pid, tb_payment_url = $url, updated_at = CurrentUtcTimestamp() WHERE id = $id;`,
    { $id: db.V.s(id), $pid: db.V.s(String(pay.paymentId)), $url: db.V.s(String(pay.paymentUrl)) });
  return { id, k, paymentUrl: pay.paymentUrl };
}

// Цифровой товар: только e-mail + оферта + согласие (минимизация ПД), qty=1, без резерва и вариантов, без доставки.
async function createDigitalOrder(i, product) {
  const bad = f => { throw new HttpError(400, 'validation', { field: f }); };
  const email = validEmail(i.email) || bad('email');
  if (i.offer !== true && i.offer !== 'true') bad('offer');
  if (i.consent !== true && i.consent !== 'true') bad('consent');
  if (!product.has_file) throw new HttpError(409, 'no_file');
  const k = randomKey(), total = product.price;
  const id = await db.tx(async run => {
    const [[c]] = await run(`SELECT value FROM counters WHERE name = 'order'u;`);
    const n = (c ? c.value : 0) + 1;
    await run(`DECLARE $n AS Int32; UPSERT INTO counters (name, value) VALUES ('order'u, $n);`, { $n: db.V.i(n) });
    const id = 'M-' + String(n).padStart(6, '0');
    await run(`DECLARE $id AS Utf8; DECLARE $k AS Utf8; DECLARE $p AS Utf8; DECLARE $pi AS Int32; DECLARE $e AS Utf8;
      UPSERT INTO orders (id, k, created_at, updated_at, status, product_id, size, qty, is_preorder, price_item, price_delivery, total,
        customer_name, customer_phone, customer_email, address_text, pvz_id, pvz_address, delivery_mode, yd_env, delivery_days,
        yd_request_id, yd_track_url, yd_error, tb_payment_id, tb_payment_url, tb_refund_id, mail_error, consent_at, admin_note, download_count)
      VALUES ($id, $k, CurrentUtcTimestamp(), CurrentUtcTimestamp(), 'new'u, $p, '-'u, 1, false, $pi, 0, $pi,
        ''u, ''u, $e, ''u, ''u, ''u, 'none'u, ''u, 0, ''u, ''u, ''u, ''u, ''u, ''u, ''u, CurrentUtcTimestamp(), ''u, 0);`,
      { $id: db.V.s(id), $k: db.V.s(k), $p: db.V.s(product.id), $pi: db.V.i(total), $e: db.V.s(email) });
    return id;
  });
  let pay;
  try {
    pay = await ext.tbank.init({
      orderId: id, amountRub: total, description: `Заказ ${id}: ${product.title}`, email, dueDate: new Date(Date.now() + envInt('RESERVE_MIN', 20) * 60000),
      receiptItems: [{ name: product.title, price_rub: total, qty: 1, object: 'intellectual_activity', method: 'full_payment' }],
      successUrl: `${ENV.SELF_URL}?a=success&id=${id}&k=${k}`, failUrl: `${ENV.SITE}/products/order/?id=${id}&k=${k}&fail=1`, notifyUrl: `${ENV.SELF_URL}?a=notify`,
    });
  } catch (e) {
    console.error('init failed', id, e.message);
    await releaseNew(id, 'cancelled');
    throw new HttpError(502, 'payment_init');
  }
  await db.query(`DECLARE $id AS Utf8; DECLARE $pid AS Utf8; DECLARE $url AS Utf8; UPDATE orders SET tb_payment_id = $pid, tb_payment_url = $url, updated_at = CurrentUtcTimestamp() WHERE id = $id;`,
    { $id: db.V.s(id), $pid: db.V.s(String(pay.paymentId)), $url: db.V.s(String(pay.paymentUrl)) });
  return { id, k, paymentUrl: pay.paymentUrl };
}

// Билет: только e-mail (для чека) + оферта + согласие, 1–QTY_MAX билетов. Резерв мест — как у мерча, в одной транзакции с номером заказа.
// Писем покупателю нет: билет — картинка на странице заказа, чек присылает банк.
async function createEventOrder(i, product) {
  const bad = f => { throw new HttpError(400, 'validation', { field: f }); };
  const email = validEmail(i.email) || bad('email');
  const qty = parseInt(i.qty, 10); if (!(qty >= 1 && qty <= QTY_MAX)) bad('qty');
  if (i.offer !== true && i.offer !== 'true') bad('offer');
  if (i.consent !== true && i.consent !== 'true') bad('consent');
  if (!product.event_at || !(Date.parse(product.event_at) > Date.now())) throw new HttpError(409, 'sales_closed');
  const code = i.promo ? String(i.promo) : '', pr = code ? findPromo(code, product.id) : null;
  if (code && !pr) throw new HttpError(400, 'validation', { field: 'promo' });
  const price = pr ? pr.price : product.price;
  const k = randomKey(), total = price * qty;
  const id = await db.tx(async run => {
    const [[v]] = await run(`DECLARE $p AS Utf8; SELECT stock, reserved FROM variants WHERE product_id = $p AND size = '-'u;`, { $p: db.V.s(product.id) });
    const left = v ? v.stock - v.reserved : 0;
    if (left < qty) throw new HttpError(409, 'sold_out', { left: Math.max(0, left) });
    if (pr) { const pl = pr.limit - await promoUsed(run, code); if (pl < qty) throw new HttpError(409, 'promo_sold_out', { promo_left: Math.max(0, pl) }); }
    await run(`DECLARE $p AS Utf8; DECLARE $q AS Int32; UPDATE variants SET reserved = reserved + $q WHERE product_id = $p AND size = '-'u;`, { $p: db.V.s(product.id), $q: db.V.i(qty) });
    const [[c]] = await run(`SELECT value FROM counters WHERE name = 'order'u;`);
    const n = (c ? c.value : 0) + 1;
    await run(`DECLARE $n AS Int32; UPSERT INTO counters (name, value) VALUES ('order'u, $n);`, { $n: db.V.i(n) });
    const id = 'M-' + String(n).padStart(6, '0');
    await run(`DECLARE $id AS Utf8; DECLARE $k AS Utf8; DECLARE $p AS Utf8; DECLARE $q AS Int32; DECLARE $pi AS Int32; DECLARE $t AS Int32; DECLARE $e AS Utf8;
      UPSERT INTO orders (id, k, created_at, updated_at, status, product_id, size, qty, is_preorder, price_item, price_delivery, total,
        customer_name, customer_phone, customer_email, address_text, pvz_id, pvz_address, delivery_mode, yd_env, delivery_days,
        yd_request_id, yd_track_url, yd_error, tb_payment_id, tb_payment_url, tb_refund_id, mail_error, consent_at, admin_note, promo)
      VALUES ($id, $k, CurrentUtcTimestamp(), CurrentUtcTimestamp(), 'new'u, $p, '-'u, $q, false, $pi, 0, $t,
        ''u, ''u, $e, ''u, ''u, ''u, 'event'u, ''u, 0, ''u, ''u, ''u, ''u, ''u, ''u, ''u, CurrentUtcTimestamp(), ''u, $pc);`,
      { $id: db.V.s(id), $k: db.V.s(k), $p: db.V.s(product.id), $q: db.V.i(qty), $pi: db.V.i(price), $t: db.V.i(total), $e: db.V.s(email), $pc: db.V.s(code) });
    return id;
  });
  let pay;
  try {
    pay = await ext.tbank.init({
      orderId: id, amountRub: total, description: `Заказ ${id}: билет × ${qty} — ${product.title}`, email, dueDate: new Date(Date.now() + envInt('RESERVE_MIN', 20) * 60000),
      // Билет удостоверяет право прохода и передаётся в момент оплаты — полный расчёт за услугу.
      receiptItems: [{ name: `Билет: ${product.title}, ${mskDate(product.event_at)}`, price_rub: price, qty, object: 'service', method: 'full_payment' }],
      successUrl: `${ENV.SELF_URL}?a=success&id=${id}&k=${k}`, failUrl: `${ENV.SITE}/products/order/?id=${id}&k=${k}&fail=1`, notifyUrl: `${ENV.SELF_URL}?a=notify`,
    });
  } catch (e) {
    console.error('init failed', id, e.message);
    await releaseNew(id, 'cancelled');
    throw new HttpError(502, 'payment_init');
  }
  await db.query(`DECLARE $id AS Utf8; DECLARE $pid AS Utf8; DECLARE $url AS Utf8; UPDATE orders SET tb_payment_id = $pid, tb_payment_url = $url, updated_at = CurrentUtcTimestamp() WHERE id = $id;`,
    { $id: db.V.s(id), $pid: db.V.s(String(pay.paymentId)), $url: db.V.s(String(pay.paymentUrl)) });
  return { id, k, paymentUrl: pay.paymentUrl };
}
// Имя для диплома: буквы (кириллица/латиница, ё), пробел, дефис, апостроф, точка; 2–60 символов после схлопывания пробелов.
const DIPLOMA_NAME_RE = /^[A-Za-zА-Яа-яЁё '’.-]+$/;
const validDiplomaName = s => { const v = String(s == null ? '' : s).trim().replace(/\s+/g, ' ');
  return v.length >= 2 && v.length <= 60 && DIPLOMA_NAME_RE.test(v) && /[A-Za-zА-Яа-яЁё]/.test(v) ? v : null; };

// Практикум (диплом): имя (печатается на дипломе) + e-mail (для чека) + оферта + согласие, qty=1, без резерва.
// Писем покупателю нет: диплом — картинка на странице заказа, чек присылает банк.
async function createDiplomaOrder(i, product) {
  const bad = f => { throw new HttpError(400, 'validation', { field: f }); };
  const name = validDiplomaName(i.name) || bad('name');
  const email = validEmail(i.email) || bad('email');
  if (i.offer !== true && i.offer !== 'true') bad('offer');
  if (i.consent !== true && i.consent !== 'true') bad('consent');
  const k = randomKey(), total = product.price;
  const id = await db.tx(async run => {
    const [[c]] = await run(`SELECT value FROM counters WHERE name = 'order'u;`);
    const n = (c ? c.value : 0) + 1;
    await run(`DECLARE $n AS Int32; UPSERT INTO counters (name, value) VALUES ('order'u, $n);`, { $n: db.V.i(n) });
    const id = 'M-' + String(n).padStart(6, '0');
    await run(`DECLARE $id AS Utf8; DECLARE $k AS Utf8; DECLARE $p AS Utf8; DECLARE $pi AS Int32; DECLARE $n AS Utf8; DECLARE $e AS Utf8;
      UPSERT INTO orders (id, k, created_at, updated_at, status, product_id, size, qty, is_preorder, price_item, price_delivery, total,
        customer_name, customer_phone, customer_email, address_text, pvz_id, pvz_address, delivery_mode, yd_env, delivery_days,
        yd_request_id, yd_track_url, yd_error, tb_payment_id, tb_payment_url, tb_refund_id, mail_error, consent_at, admin_note)
      VALUES ($id, $k, CurrentUtcTimestamp(), CurrentUtcTimestamp(), 'new'u, $p, '-'u, 1, false, $pi, 0, $pi,
        $n, ''u, $e, ''u, ''u, ''u, 'diploma'u, ''u, 0, ''u, ''u, ''u, ''u, ''u, ''u, ''u, CurrentUtcTimestamp(), ''u);`,
      { $id: db.V.s(id), $k: db.V.s(k), $p: db.V.s(product.id), $pi: db.V.i(total), $n: db.V.s(name), $e: db.V.s(email) });
    return id;
  });
  let pay;
  try {
    pay = await ext.tbank.init({
      orderId: id, amountRub: total, description: `Заказ ${id}: ${product.title}`, email, dueDate: new Date(Date.now() + envInt('RESERVE_MIN', 20) * 60000),
      receiptItems: [{ name: 'Практикум: ' + product.title, price_rub: product.price, qty: 1, object: 'service', method: 'full_payment' }],
      successUrl: `${ENV.SELF_URL}?a=success&id=${id}&k=${k}`, failUrl: `${ENV.SITE}/products/order/?id=${id}&k=${k}&fail=1`, notifyUrl: `${ENV.SELF_URL}?a=notify`,
    });
  } catch (e) {
    console.error('init failed', id, e.message);
    await releaseNew(id, 'cancelled');
    throw new HttpError(502, 'payment_init');
  }
  await db.query(`DECLARE $id AS Utf8; DECLARE $pid AS Utf8; DECLARE $url AS Utf8; UPDATE orders SET tb_payment_id = $pid, tb_payment_url = $url, updated_at = CurrentUtcTimestamp() WHERE id = $id;`,
    { $id: db.V.s(id), $pid: db.V.s(String(pay.paymentId)), $url: db.V.s(String(pay.paymentUrl)) });
  return { id, k, paymentUrl: pay.paymentUrl };
}
// ДД.ММ.ГГГГ ЧЧ:ММ по Москве — для чека.
const mskDate = iso => new Date(iso).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');

// new → expired|cancelled с возвратом резерва (одна транзакция). Возвращает true, если перевёл.
async function releaseNew(id, to) {
  return db.tx(async run => {
    const [[o]] = await run(`DECLARE $id AS Utf8; SELECT status, product_id, size, qty, is_preorder, delivery_mode, stock_pool FROM orders WHERE id = $id;`, { $id: db.V.s(id) });
    if (!o || o.status !== 'new') return false;
    await run(`DECLARE $id AS Utf8; DECLARE $to AS Utf8; UPDATE orders SET status = $to, updated_at = CurrentUtcTimestamp() WHERE id = $id AND status = 'new'u;`, { $id: db.V.s(id), $to: db.V.s(to) });
    if (!o.is_preorder && !noStock(o)) {
      const sk = stockKey(o.stock_pool, o.product_id, o.size);
      await run(`DECLARE $p AS Utf8; DECLARE $s AS Utf8; DECLARE $q AS Int32; UPDATE variants SET reserved = Greatest(reserved - $q, 0) WHERE product_id = $p AND size = $s;`, { $p: db.V.s(sk.pid), $s: db.V.s(sk.size), $q: db.V.i(o.qty) });
    }
    return true;
  });
}

let lastPurge = 0;
async function gc() {
  const cutoff = new Date(Date.now() - envInt('RESERVE_MIN', 20) * 60000);
  const [rows] = await db.query(`DECLARE $c AS Timestamp; SELECT id FROM orders VIEW by_status WHERE status = 'new'u AND created_at < $c LIMIT 100;`, { $c: db.V.ts(cutoff) });
  let n = 0; for (const r of rows) if (await releaseNew(r.id, 'expired')) n++;
  return n;
}

// Тяжёлое обслуживание: обезличивание, копии заказов книги в бакет, чистка заявок «сообщите мне». Вызывается из админки
// (admin/summary), не чаще раза в 6 часов на экземпляр. Из каталога и заказа не вызывать: на холодном экземпляре это
// 20–30 с, и каталог для покупателя падал по таймауту функции (13.10.2026).
async function maintenance() {
  if (Date.now() - lastPurge <= 6 * 3600000) return;
  lastPurge = Date.now();
  try { await purgePd(); } catch (e) { console.error('purgePd', e.message); }
  try { await backupBookOrders(); } catch (e) { console.error('backupBookOrders', e.message); }
  try { await require('./waitlist').purge(); } catch (e) { console.error('waitlist purge', e.message); }
}

// Срок хранения ПД из политики и согласия (/merch/privacy/, /consent/) — 3 года с даты заказа. Потом заказ обезличивается:
// контакты и адрес стираются, номер, товар и суммы остаются для учёта. Возвращает число обезличенных заказов.
async function purgePd() {
  const cutoff = new Date(Date.now() - envInt('PD_RETENTION_DAYS', 1095) * 86400000);
  const [rows] = await db.query(`DECLARE $c AS Timestamp; SELECT id FROM orders WHERE created_at < $c AND customer_email != ''u LIMIT 100;`, { $c: db.V.ts(cutoff) });
  const pool = 10; // апдейт + удаление бэкапа параллельно пачками, а не по одному
  for (let i = 0; i < rows.length; i += pool) {
    await Promise.all(rows.slice(i, i + pool).map(async r => {
      await db.query(`DECLARE $id AS Utf8; UPDATE orders SET customer_name = ''u, customer_phone = ''u, customer_email = ''u, address_text = ''u, pvz_address = ''u, inscription = ''u, addr = ''u, updated_at = CurrentUtcTimestamp() WHERE id = $id;`, { $id: db.V.s(r.id) });
      try { await s3.deleteObject(backupKey(r.id)); } catch (e) { console.error('purgePd backup', r.id, e.message); } // копия предзаказа книги, если была
      console.log('purgePd', r.id);
    }));
  }
  return rows.length;
}

// ---------- оплата ----------
// run — функция транзакции (читать внутри tx) или null (авто-транзакция).
// Поля для админки (предупреждение перед возвратом скачанного): kind заказа и отметки скачивания, NULL → 0/null.
const orderExtras = o => ({ kind: orderKind(o), downloaded_at: o.downloaded_at || null, download_count: o.download_count || 0, needs_closing: needsClosing(o) });
async function loadOrderWithProduct(run, id) {
  if (id === undefined) { id = run; run = null; }
  const q = run || db.query;
  const [[o]] = await q(`DECLARE $id AS Utf8; SELECT * FROM orders WHERE id = $id;`, { $id: db.V.s(id) });
  if (!o) return null;
  const product = await getProduct(o.product_id, { admin: true });
  return { ...o, product_title: product ? product.title : o.product_id, preorder_ship_by: product ? product.preorder_ship_by : '', product, ...orderExtras(o) };
}

async function confirmPaid(orderId, paymentId, amountRub) {
  const r = await db.tx(async run => {
    const [[o]] = await run(`DECLARE $id AS Utf8; SELECT status, total, product_id, size, qty, is_preorder, tb_payment_id, delivery_mode, stock_pool FROM orders WHERE id = $id;`, { $id: db.V.s(orderId) });
    if (!o) return { ok: false, reason: 'no_order' };
    if (o.status !== 'new') return { ok: false, reason: o.status };
    if (Number(amountRub) !== o.total) { console.error('AMOUNT MISMATCH', orderId, amountRub, o.total); return { ok: false, reason: 'amount' }; }
    await run(`DECLARE $id AS Utf8; DECLARE $pid AS Utf8; UPDATE orders SET status = 'paid'u, tb_payment_id = $pid, updated_at = CurrentUtcTimestamp() WHERE id = $id AND status = 'new'u;`, { $id: db.V.s(orderId), $pid: db.V.s(String(paymentId)) });
    if (noStock(o)) return { ok: true };
    if (o.is_preorder) await run(`DECLARE $p AS Utf8; DECLARE $s AS Utf8; DECLARE $q AS Int32; UPDATE variants SET preorder_count = preorder_count + $q WHERE product_id = $p AND size = $s;`, { $p: db.V.s(o.product_id), $s: db.V.s(o.size), $q: db.V.i(o.qty) });
    else {
      const sk = stockKey(o.stock_pool, o.product_id, o.size);
      await run(`DECLARE $p AS Utf8; DECLARE $s AS Utf8; DECLARE $q AS Int32; UPDATE variants SET stock = Greatest(stock - $q, 0), reserved = Greatest(reserved - $q, 0) WHERE product_id = $p AND size = $s;`, { $p: db.V.s(sk.pid), $s: db.V.s(sk.size), $q: db.V.i(o.qty) });
    }
    return { ok: true };
  });
  if (!r.ok) {
    if (r.reason === 'expired' || r.reason === 'cancelled') {
      try { await ext.tbank.cancel(paymentId); } catch (e) { console.error('late refund failed', orderId, e.message); }
      const o = await loadOrderWithProduct(orderId);
      try { await ext.mail.send({ to: ENV.OWNER_EMAIL, ...mail.tplOwnerLatePayment(o, paymentId) }); } catch (e) { console.error('mail', e.message); }
      return { ok: false, reason: 'late_refunded' };
    }
    if (r.reason === 'amount') {
      const o = await loadOrderWithProduct(orderId);
      try { await ext.mail.send({ to: ENV.OWNER_EMAIL, subject: `Сумма платежа не совпала: ${orderId}`, text: `Заказ ${orderId}: ожидалось ${o.total} ₽, банк подтвердил ${amountRub} ₽, платёж ${paymentId}. Заказ оставлен в new — разберись вручную.`, html: '' }); } catch (e) { console.error('mail', e.message); }
    }
    return r;
  }
  // Статус уже paid — сбой побочных эффектов не должен ронять notify (банк повторит, но следующий вызов увидит paid и ничего не сделает).
  try { await afterPaid(orderId); } catch (e) { console.error('afterPaid', orderId, e.message); }
  return { ok: true };
}

const FIELDS = new Set(['mail_error', 'yd_error', 'admin_note', 'mark_codes', 'closing_receipt_at', 'closing_error']);
async function setField(id, field, value) {
  if (!FIELDS.has(field)) throw new Error('bad field ' + field);
  await db.query(`DECLARE $id AS Utf8; DECLARE $v AS Utf8; UPDATE orders SET ${field} = $v, updated_at = CurrentUtcTimestamp() WHERE id = $id;`, { $id: db.V.s(id), $v: db.V.s(value) });
}

async function afterPaid(id) {
  const o = await loadOrderWithProduct(id);
  const errs = [];
  try { await ext.mail.send({ to: ENV.OWNER_EMAIL, ...mail.tplOwnerNewOrder(o) }); } catch (e) { errs.push('owner:' + e.message); }
  // Ивент: письмо покупателю с билетом PDF во вложении (рисуем на сервере, дублирует билет на странице заказа).
  if (isEvent(o)) try {
    const t = { number: o.id, product: o.product_id, title: o.product_title, event_at: o.product ? o.product.event_at : '', venue: o.product ? o.product.venue : '', age_mark: o.product ? o.product.age_mark : '', qty: o.qty, price_item: o.price_item, total: o.total };
    const pdf = await ticket.build(t);
    await ext.mail.send({ to: o.customer_email, attachments: [{ filename: `bilet-${o.id}.pdf`, content: pdf, contentType: 'application/pdf' }], ...mail.tplCustomerTicket(o) });
  } catch (e) { errs.push('customer:' + e.message); }
  else if (!isDiploma(o)) try { await ext.mail.send({ to: o.customer_email, ...(isDigital(o) ? mail.tplCustomerAccess(o) : mail.tplCustomerPaid(o)) }); } catch (e) { errs.push('customer:' + e.message); }
  if (errs.length) await setField(id, 'mail_error', errs.join(' | ').slice(0, 500));
  if (o.delivery_mode === 'yandex' && !o.is_preorder) await createYd(o); // предзаказ: вещи ещё нет — заявка кнопкой в админке, когда готова
  if (o.product && o.product.kind === 'book') await backupOrder(o);
}

// Копия оплаченного заказа книги в закрытом бакете (preorders/<id>.json; публично открыт только p/*): отправка будет через месяцы,
// данные покупателя не должны зависеть от одной базы. Стирается вместе с ПД через 3 года (purgePd).
const backupKey = id => `preorders/${id}.json`;
async function backupOrder(o) {
  const { product, k, tb_payment_url, ...row } = o;
  try { await s3.putObject(backupKey(o.id), JSON.stringify({ ...row, addr: parseJson(o.addr, {}), saved_at: new Date().toISOString() }, null, 2), 'application/json'); }
  catch (e) { console.error('backup', o.id, e.message); await setField(o.id, 'mail_error', ('backup:' + e.message).slice(0, 500)); }
}

// Раз в 6 часов (из gc) копии всех оплаченных заказов книги перезаписываются: если запись при оплате сорвалась — восстановится,
// смена статуса и заметки тоже попадут в копию. Заказов книги — десятки, перезапись дешёвая.
const BACKUP_STATUSES = ['paid', 'packed', 'shipped', 'done'];
// Бэкап каждого оплаченного+ заказа книги. HEAD-пропуск неизменённых: S3 кладёт LastModified,
// поэтому перезаписываем только заказы, чей updated_at новее бэкапа (S3 секундная точность — эпсилон 2 с).
async function backupBookOrders() {
  const [rows, ps] = await db.query(`SELECT * FROM orders; SELECT id, title, kind FROM products;`);
  const books = Object.fromEntries(ps.filter(p => p.kind === 'book').map(p => [p.id, p]));
  const targets = rows.filter(o => books[o.product_id] && BACKUP_STATUSES.includes(o.status) && o.customer_email);
  let n = 0;
  const pool = 8; // S3-запросы параллельно пачками, а не по одному (сводка открывалась ~15 с из-за этого цикла)
  for (let i = 0; i < targets.length; i += pool) {
    await Promise.all(targets.slice(i, i + pool).map(async o => {
      try {
        const h = await s3.headObject(backupKey(o.id));
        // Эпсилон 2 с: LastModified в S3 без миллисекунд, бэкап пишется сразу после updated_at заказа.
        if (h && h.lastModified && o.updated_at && h.lastModified.getTime() + 2000 >= new Date(o.updated_at).getTime()) return;
      } catch (e) { console.error('backup head', o.id, e.message); } // сбой HEAD — бэкапим, как раньше
      await backupOrder({ ...o, product_title: books[o.product_id].title }); n++;
    }));
  }
  return n;
}

// Предзаказы книги для админки: все заказы товаров kind=book, кроме неоплаченных и просроченных, с адресом по частям и надписью.
async function bookOrders() {
  const [rows, ps] = await db.query(`SELECT * FROM orders; SELECT id, title, kind FROM products;`);
  const books = Object.fromEntries(ps.filter(p => p.kind === 'book').map(p => [p.id, p.title]));
  return rows.filter(o => books[o.product_id] && !['new', 'expired'].includes(o.status)).sort((a, b) => a.created_at - b.created_at)
    .map(o => ({ id: o.id, created_at: o.created_at, status: o.status, product_id: o.product_id, product_title: books[o.product_id], qty: o.qty, total: o.total,
      price_item: o.price_item, price_delivery: o.price_delivery, name: o.customer_name, phone: o.customer_phone, email: o.customer_email,
      address_text: o.address_text || (o.pvz_address ? 'ПВЗ: ' + o.pvz_address : ''), pvz_id: o.pvz_id || '', pvz_address: o.pvz_address || '', delivery_mode: o.delivery_mode, yd_request_id: o.yd_request_id || '', addr: parseJson(o.addr, {}), inscription: o.inscription || '', admin_note: o.admin_note || '' }));
}

async function createYd(o) {
  try {
    const r = await ext.yd.createRequest(o, o.product);
    const got = Math.ceil(parseFloat(String(r.price || '0').replace(/[^\d.]/g, ''))) || 0;
    // Отрицательный_diff — остаток буфера чекаута, это норма; ошибка только когда магазину пришлось доплатить.
    const err = got > o.price_delivery ? `price_diff:${got - o.price_delivery}` : '';
    await db.query(`DECLARE $id AS Utf8; DECLARE $r AS Utf8; DECLARE $t AS Utf8; DECLARE $e AS Utf8; UPDATE orders SET yd_request_id = $r, yd_track_url = $t, yd_error = $e, updated_at = CurrentUtcTimestamp() WHERE id = $id;`,
      { $id: db.V.s(o.id), $r: db.V.s(String(r.request_id || '')), $t: db.V.s(String(r.track_url || '')), $e: db.V.s(err) });
  } catch (e) { console.error('yd', o.id, e.message); await setField(o.id, 'yd_error', String(e.code ? e.code + ': ' : '') + String(e.message).slice(0, 500)); }
}

// ---------- публичные чтения ----------
async function getStatus(id, k) {
  const [[o]] = await db.query(`DECLARE $id AS Utf8; SELECT k, status, total, is_preorder, product_id, delivery_mode, downloaded_at, qty, price_item, customer_name, updated_at FROM orders WHERE id = $id;`, { $id: db.V.s(id) });
  if (!o || !k || o.k !== k) return null;
  const p = await getProduct(o.product_id, { admin: true });
  const dig = isDigital(o);
  const s = { id, status: o.status, total: o.total, is_preorder: o.is_preorder, preorder_ship_by: p ? p.preorder_ship_by : '',
    kind: orderKind(o), can_download: dig && DL_STATUSES.includes(o.status), downloaded: !!o.downloaded_at };
  // Билет (реквизиты формы приказа Минкультуры № 702) — только после оплаты; страница рисует из него билет (PNG-превью и PDF); product — чтобы взять картинку билета с сайта.
  if (isEvent(o) && DL_STATUSES.includes(o.status) && p) s.ticket = { number: id, product: o.product_id, title: p.title, event_at: p.event_at, venue: p.venue, age_mark: p.age_mark, qty: o.qty, price_item: o.price_item, total: o.total };
  // Диплом практикума — только после оплаты. Отдельной даты оплаты в orders нет: берётся updated_at (у оплаченного диплома его меняет лишь оплата,
  // а позже — только заметка админа или ошибка письма владельцу).
  if (isDiploma(o) && DL_STATUSES.includes(o.status)) s.diploma = { number: id, name: o.customer_name || '', title: p ? p.title : o.product_id, date: o.updated_at ? new Date(o.updated_at).toISOString() : new Date().toISOString() };
  return s;
}
async function getPayInfo(id, k) {
  const [[o]] = await db.query(`DECLARE $id AS Utf8; SELECT k, status, total, tb_payment_id, tb_payment_url, delivery_mode FROM orders WHERE id = $id;`, { $id: db.V.s(id) });
  return (o && k && o.k === k) ? { status: o.status, total: o.total, tb_payment_id: o.tb_payment_id, tb_payment_url: o.tb_payment_url, kind: orderKind(o) } : null;
}
// Страница заказа на сайте: мерч — в /merch/, цифровые товары, билеты и практикумы — в /products/.
const orderPage = (kind, id, k) => `${ENV.SITE}/${['digital', 'event', 'diploma'].includes(kind) ? 'products' : 'merch'}/order/?id=${encodeURIComponent(id)}&k=${encodeURIComponent(k)}`;

// Скачивание архива: первое — отметка downloaded_at (основание правила возврата), каждое — download_count + 1.
// Возвращает presigned GET (10 минут) с именем <product_id>.zip.
async function download(id, k) {
  const [[o]] = await db.query(`DECLARE $id AS Utf8; SELECT k, status, product_id, delivery_mode FROM orders WHERE id = $id;`, { $id: db.V.s(id) });
  if (!o || !k || o.k !== k || !isDigital(o)) throw new HttpError(404, 'no_order');
  if (!DL_STATUSES.includes(o.status)) throw new HttpError(403, 'not_paid');
  const p = await getProduct(o.product_id, { admin: true });
  if (!p || !p.file_key) throw new HttpError(409, 'no_file');
  await db.query(`DECLARE $id AS Utf8; UPDATE orders SET downloaded_at = COALESCE(downloaded_at, CurrentUtcTimestamp()), download_count = COALESCE(download_count, 0) + 1, updated_at = CurrentUtcTimestamp() WHERE id = $id;`, { $id: db.V.s(id) });
  return s3.presignGet(p.file_key, 600, `${p.id}.zip`);
}
// Бесплатный архив во время акции: без заказа и без ПД — presigned GET (10 минут) с именем <id>.zip, как у платного.
async function freeDownload(id) {
  const p = await getProduct(id, { admin: true });
  if (!p || !p.active || p.kind !== 'digital') throw new HttpError(404, 'no_product');
  if (!p.free_file_key) throw new HttpError(409, 'no_file');
  if (!p.free_active) throw new HttpError(410, 'promo_over');
  console.log('free download', id);
  await bumpCounter(`free_dl:${id}`).catch(e => console.error('free_dl counter', id, e.message)); // счётчик не должен ломать скачивание
  return s3.presignGet(p.free_file_key, 600, `${id}.zip`);
}
// Счётчики статистики в таблице counters (name → value): free_dl:<product_id> — бесплатные скачивания.
async function bumpCounter(name) {
  await db.tx(async run => {
    const [[c]] = await run(`DECLARE $n AS Utf8; SELECT value FROM counters WHERE name = $n;`, { $n: db.V.s(name) });
    await run(`DECLARE $n AS Utf8; DECLARE $v AS Int32; UPSERT INTO counters (name, value) VALUES ($n, $v);`, { $n: db.V.s(name), $v: db.V.i((c ? c.value : 0) + 1) });
  });
}
// Сколько раз скачан цифровой товар (для страницы товара): бесплатные + по оплаченным заказам.
async function downloadCount(id) {
  const [[c], [o]] = await db.query(`DECLARE $n AS Utf8; DECLARE $id AS Utf8; SELECT value FROM counters WHERE name = $n; SELECT SUM(COALESCE(download_count, 0)) AS s FROM orders WHERE product_id = $id AND (status = 'paid'u OR status = 'done'u);`, { $n: db.V.s('free_dl:' + id), $id: db.V.s(id) });
  return (c ? c.value : 0) + Number((o && o.s) || 0);
}
// Статистика по продуктам для админки: бесплатные скачивания, оплаченные заказы, скачивания по оплаченным заказам.
async function productStats() {
  const [cs, os, ps] = await db.query(`SELECT name, value FROM counters WHERE StartsWith(name, 'free_dl:'u); SELECT product_id, status, qty, COALESCE(download_count, 0) AS dl FROM orders; SELECT id, kind, title FROM products;`);
  const prod = Object.fromEntries(ps.map(p => [p.id, p])); // скачивания имеют смысл только у kind='digital'
  const st = {}; const row = id => (st[id] = st[id] || { kind: (prod[id] && prod[id].kind) || 'physical', title: (prod[id] && prod[id].title) || id, free_downloads: 0, paid_orders: 0, paid_qty: 0, paid_downloads: 0, to_ship: 0 });
  for (const c of cs) row(c.name.slice(8)).free_downloads = c.value;
  for (const o of os) {
    if (DL_STATUSES.includes(o.status)) { const r = row(o.product_id); r.paid_orders++; r.paid_qty += o.qty || 1; r.paid_downloads += o.dl; }
    if (['paid', 'packed'].includes(o.status) && (!prod[o.product_id] || (prod[o.product_id].kind || 'physical') === 'physical')) row(o.product_id).to_ship++; // ждут отправки: вещи (книга — своя вкладка)
  }
  return st;
}
async function getPayUrl(id, k) { const i = await getPayInfo(id, k); return (i && i.status === 'new' && i.tb_payment_url) ? i.tb_payment_url : null; }

// ---------- админ ----------
const NEXT = { paid: 'packed', packed: 'shipped', shipped: 'done' };
const NEXT_DIGITAL = {}; // цифровой: переходов нет — packed/shipped закрыли бы покупателю скачивание (can_download только paid|done)
const nextStatus = o => (isDigital(o) || isEvent(o) || isDiploma(o) ? NEXT_DIGITAL : NEXT)[o.status]; // у билета и практикума тоже нет «собран/отправлен»
// ---------- закрывающий чек и коды маркировки ----------
// Нужен, если первый чек был «предоплата 100%» (предзаказ или маркированный товар): при передаче товара — чек полного расчёта.
const needsClosing = o => ['physical', 'book'].includes(orderKind(o)) && !!(o.prepay_receipt || o.is_preorder);
// Код маркировки «Честного знака»: 01 + GTIN (14 цифр) + 21 + серийный номер; хвост с криптоподписью (91/92/93) — если сканер его отдал.
const MARK_RE = /^01\d{14}21\S{1,20}/;
function parseMarkCodes(raw) {
  const list = (Array.isArray(raw) ? raw : String(raw || '').split(/\r?\n/)).map(s => String(s).replace(/^\s+|\s+$/g, '')).filter(Boolean);
  const bad = list.find(c => !MARK_RE.test(c) || c.length > 200);
  if (bad) throw new HttpError(400, 'validation', { field: 'mark_codes', code: bad.slice(0, 40) });
  if (new Set(list).size !== list.length) throw new HttpError(400, 'validation', { field: 'mark_codes', reason: 'duplicate' });
  return list;
}
const storedCodes = o => { try { const a = JSON.parse(o.mark_codes || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };

async function setMarkCodes(id, raw) {
  const o = await loadOrderWithProduct(id);
  if (!o) throw new HttpError(404, 'no_order');
  if (o.closing_receipt_at) throw new HttpError(409, 'closing_done');
  const codes = parseMarkCodes(raw);
  if (codes.length > o.qty) throw new HttpError(400, 'validation', { field: 'mark_codes', reason: 'too_many', need: o.qty });
  await setField(id, 'mark_codes', JSON.stringify(codes));
  return loadOrderWithProduct(id);
}

// Отправить закрывающий чек. Маркированный товар — по коду на каждую штуку (qty позиций по 1 шт). Доставка в первом чеке уже была полным расчётом.
async function sendClosing(id) {
  const o = await loadOrderWithProduct(id);
  if (!o) throw new HttpError(404, 'no_order');
  if (!needsClosing(o)) throw new HttpError(409, 'closing_not_needed');
  if (o.closing_receipt_at) return o;
  if (!['paid', 'packed', 'shipped', 'done'].includes(o.status) || !o.tb_payment_id) throw new HttpError(409, 'bad_transition', { from: o.status });
  const marked = !!(o.product && o.product.marked);
  let codes = storedCodes(o);
  // Коды не вписаны в заказ руками — берём из пула товара (или общего пула заготовок, строго по GTIN размера).
  if (marked && codes.length < o.qty) {
    const poolId = o.stock_pool || (o.product && o.product.stock_pool) || o.product_id;
    const gtin = (markpool.POOL_GTIN[poolId] && markpool.POOL_GTIN[poolId][baseSize(o.size)]) || '';
    const fromPool = await markpool.take(poolId, o.qty - codes.length, gtin);
    if (fromPool.length) { codes = [...codes, ...fromPool]; await setField(id, 'mark_codes', JSON.stringify(codes)); }
  }
  if (marked && codes.length !== o.qty) throw new HttpError(409, 'need_mark_codes', { need: o.qty, have: codes.length });
  const name = `${o.product_title}${o.size && o.size !== '-' ? ' ' + o.size : ''}`;
  const items = marked ? codes.map(c => ({ name, price_rub: o.price_item, qty: 1, object: 'commodity', method: 'full_payment', mark_code: c }))
    : [{ name, price_rub: o.price_item, qty: o.qty, object: 'commodity', method: 'full_payment' }];
  let res;
  try { res = await ext.tbank.closingReceipt(o.tb_payment_id, o.customer_email, items); }
  catch (e) { await setField(id, 'closing_error', e.message.slice(0, 500)); throw new HttpError(502, 'closing_failed', { message: e.message }); }
  if (!res || res.Success !== true) {
    const msg = JSON.stringify(res || {}).slice(0, 500);
    await setField(id, 'closing_error', msg);
    throw new HttpError(502, 'closing_failed', { tb: res });
  }
  await setField(id, 'closing_error', '');
  await setField(id, 'closing_receipt_at', new Date().toISOString());
  console.log('closing receipt', id, o.qty, marked ? 'marked' : '');
  return loadOrderWithProduct(id);
}

async function transition(id, to, { note } = {}) {
  // Передача в доставку = момент расчёта: закрывающий чек до смены статуса. Нет кодов маркировки — статус не меняется.
  if (to === 'shipped') { const cur = await loadOrderWithProduct(id); if (cur && nextStatus(cur) === to && needsClosing(cur) && !cur.closing_receipt_at) await sendClosing(id); }
  const o = await db.tx(async run => {
    const [[o]] = await run(`DECLARE $id AS Utf8; SELECT status, product_id, size, qty, is_preorder, delivery_mode FROM orders WHERE id = $id;`, { $id: db.V.s(id) });
    if (!o || nextStatus(o) !== to) throw new HttpError(409, 'bad_transition', { from: o && o.status, to });
    await run(`DECLARE $id AS Utf8; DECLARE $from AS Utf8; DECLARE $to AS Utf8; UPDATE orders SET status = $to, updated_at = CurrentUtcTimestamp() WHERE id = $id AND status = $from;`, { $id: db.V.s(id), $from: db.V.s(o.status), $to: db.V.s(to) });
    if (to === 'shipped' && o.is_preorder) await run(`DECLARE $p AS Utf8; DECLARE $s AS Utf8; DECLARE $q AS Int32; UPDATE variants SET preorder_count = Greatest(preorder_count - $q, 0) WHERE product_id = $p AND size = $s;`, { $p: db.V.s(o.product_id), $s: db.V.s(o.size), $q: db.V.i(o.qty) });
    return o;
  });
  if (note !== undefined && note !== null) await setField(id, 'admin_note', String(note).slice(0, 1000));
  const full = await loadOrderWithProduct(id);
  if (to === 'shipped') await fillTrack(full);
  if (to === 'shipped') { try { await ext.mail.send({ to: full.customer_email, ...mail.tplCustomerShipped(full) }); } catch (e) { await setField(id, 'mail_error', 'shipped:' + e.message); } }
  return full;
}

async function cancel(id) {
  const cur = await loadOrderWithProduct(id);
  if (!cur) throw new HttpError(404, 'no_order');
  if (cur.status === 'new') {
    if (!(await releaseNew(id, 'cancelled'))) { const now = await loadOrderWithProduct(id); throw new HttpError(409, 'bad_transition', { from: now && now.status, to: 'cancelled' }); }
    return loadOrderWithProduct(id);
  }
  if (cur.status !== 'paid' && cur.status !== 'packed') throw new HttpError(409, 'bad_transition', { from: cur.status, to: 'cancelled' });
  const res = await ext.tbank.cancel(cur.tb_payment_id);
  if (!res || res.Success === false) throw new HttpError(502, 'refund_failed', { tb: res });
  await db.tx(async run => {
    const [[o]] = await run(`DECLARE $id AS Utf8; SELECT status, product_id, size, qty, is_preorder, delivery_mode FROM orders WHERE id = $id;`, { $id: db.V.s(id) });
    if (!o || (o.status !== 'paid' && o.status !== 'packed')) throw new HttpError(409, 'bad_transition', { from: o && o.status, to: 'cancelled' });
    await run(`DECLARE $id AS Utf8; DECLARE $from AS Utf8; DECLARE $r AS Utf8; UPDATE orders SET status = 'cancelled'u, tb_refund_id = $r, updated_at = CurrentUtcTimestamp() WHERE id = $id AND status = $from;`, { $id: db.V.s(id), $from: db.V.s(o.status), $r: db.V.s(String(res.PaymentId || cur.tb_payment_id)) });
    // Билет: место возвращается в продажу.
    if (isEvent(o)) await run(`DECLARE $p AS Utf8; DECLARE $q AS Int32; UPDATE variants SET stock = stock + $q WHERE product_id = $p AND size = '-'u;`, { $p: db.V.s(o.product_id), $q: db.V.i(o.qty) });
    if (o.is_preorder && !noStock(o)) await run(`DECLARE $p AS Utf8; DECLARE $s AS Utf8; DECLARE $q AS Int32; UPDATE variants SET preorder_count = Greatest(preorder_count - $q, 0) WHERE product_id = $p AND size = $s;`, { $p: db.V.s(o.product_id), $s: db.V.s(o.size), $q: db.V.i(o.qty) });
  });
  const full = await loadOrderWithProduct(id);
  try { await ext.mail.send({ to: full.customer_email, ...mail.tplCustomerCancelled(full) }); } catch (e) { await setField(id, 'mail_error', 'cancelled:' + e.message); }
  return full;
}

async function retryYd(id) { const o = await loadOrderWithProduct(id); if (!o) throw new HttpError(404, 'no_order'); await createYd(o); return loadOrderWithProduct(id); }
async function setNote(id, note) { await setField(id, 'admin_note', String(note || '').slice(0, 1000)); return loadOrderWithProduct(id); }
async function listOrders({ status } = {}) {
  const [rows, ps] = status
    ? await db.query(`DECLARE $st AS Utf8; SELECT * FROM orders VIEW by_status WHERE status = $st; SELECT id, title FROM products;`, { $st: db.V.s(status) })
    : await db.query(`SELECT * FROM orders; SELECT id, title FROM products;`);
  const titles = Object.fromEntries(ps.map(p => [p.id, p.title]));
  return rows.sort((a, b) => b.created_at - a.created_at).map(o => ({ ...o, product_title: titles[o.product_id] || o.product_id, ...orderExtras(o) }));
}
// Трек-ссылка Яндекса сразу после confirm часто пустая — дозапрашиваем, когда заказ открывают в админке и перед письмом «Отправлен».
async function fillTrack(o) {
  if (!o || !o.yd_request_id || o.yd_track_url) return o;
  try { const i = await ext.yd.requestInfo(o.yd_request_id); if (i && i.sharing_url) { o.yd_track_url = String(i.sharing_url); await setField(o.id, 'yd_track_url', o.yd_track_url); } }
  catch (e) { console.error('yd track', o.id, e.message); }
  return o;
}
// Яндекс закрывает доставку сам: «отправлен» → «выполнен» по DELIVERED_FINISH, «возврат» по RETURNED*.
// Опрашиваем несколько заявок за вызов (из admin/summary) — не гоняем холодный старт на каждый заказ.
const YD_FINAL = { DELIVERED_FINISH: 'done', RETURNED: 'returned', RETURNED_FINISH: 'returned' };
async function syncYdStatuses(limit = 4) {
  if (ext.yd.mode() !== 'prod') return { checked: 0 };
  const [rows] = await db.query(`DECLARE $st AS Utf8; SELECT id, yd_request_id, yd_track_url FROM orders VIEW by_status WHERE status = $st AND yd_request_id IS NOT NULL AND yd_request_id != '';`, { $st: db.V.s('shipped') });
  const targets = (rows || []).slice(0, limit);
  let checked = 0;
  await Promise.all(targets.map(async o => {
    try {
      const i = await ext.yd.requestInfo(o.yd_request_id);
      checked++;
      const st = i && i.state && i.state.status;
      if (i && i.sharing_url && !o.yd_track_url) await setField(o.id, 'yd_track_url', String(i.sharing_url));
      const to = YD_FINAL[st];
      if (to) await db.query(`DECLARE $id AS Utf8; DECLARE $to AS Utf8; UPDATE orders SET status = $to, updated_at = CurrentUtcTimestamp() WHERE id = $id AND status = 'shipped';`, { $id: db.V.s(o.id), $to: db.V.s(to) });
    } catch (e) { console.error('yd sync', o.id, e.message); }
  }));
  return { checked };
}
const getOrder = async id => fillTrack(await loadOrderWithProduct(id));

module.exports = { baseSize, needsClosing, parseMarkCodes, setMarkCodes, sendClosing, bookOrders, backupOrder, backupBookOrders, productStats, downloadCount, bumpCounter, catalog, getProduct, createOrder, confirmPaid, gc, maintenance, purgePd, getStatus, getPayInfo, getPayUrl, download, freeDownload, orderPage, nextStatus, isDigital, isEvent, isDiploma, validDiplomaName, transition, cancel, retryYd, setNote, listOrders, getOrder, loadOrderWithProduct, syncYdStatuses, QTY_MAX };

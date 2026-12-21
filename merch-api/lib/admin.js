// Админ-маршруты. Доступ по JWT (пароль в ADMIN_PASSWORD, 30 дней).
const crypto = require('crypto');
const db = require('./ydb'); const orders = require('./orders'); const jwt = require('./jwt'); const s3 = require('./s3'); const ext = require('./ext'); const subscribers = require('./subscribers'); const clients = require('./clients'); const inbox = require('./inbox'); const waitlist = require('./waitlist'); const markpool = require('./markpool'); const articles = require('./articles'); const comments = require('./comments');
const { json, HttpError } = require('./util');
const ENV = process.env;
const fails = { n: 0, at: 0 }; // rate-limit логина на инстанс: 5 неудач / 10 мин

function login(body) {
  if (Date.now() - fails.at >= 600000) fails.n = 0;
  if (fails.n >= 5) throw new HttpError(429, 'too_many');
  const a = Buffer.from(String(body.password || '')), b = Buffer.from(ENV.ADMIN_PASSWORD || '');
  if (!b.length || a.length !== b.length || !crypto.timingSafeEqual(a, b)) { fails.n++; fails.at = Date.now(); throw new HttpError(401, 'bad_password'); }
  fails.n = 0;
  return json(200, { token: jwt.sign({ role: 'admin' }, 30 * 86400) });
}
const requireAuth = auth => { const t = String(auth || '').replace(/^Bearer\s+/i, ''); const p = jwt.verify(t); if (!p || p.role !== 'admin') throw new HttpError(401, 'unauthorized'); };

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
const PHOTO_KEY_RE = /^p\/[a-z0-9][a-z0-9-]{1,40}\/[0-9a-f]+\.(jpg|png)$/;
const fileKeyOk = (id, key) => key === '' || (key.startsWith(`d/${id}/`) && /^[0-9a-f]+\.zip$/.test(key.slice(id.length + 3)));
const AGE_MARKS = ['0+', '6+', '12+', '16+', '18+'];
const ORDER_STATUSES = ['new', 'paid', 'packed', 'shipped', 'done', 'returned', 'cancelled', 'expired'];
async function upsertProduct(b) {
  const id = String(b.id || ''); if (!SLUG_RE.test(id)) throw new HttpError(400, 'validation', { field: 'id' });
  const title = String(b.title || '').trim(); if (!title) throw new HttpError(400, 'validation', { field: 'title' });
  const price = parseInt(b.price, 10); if (!(price >= 1)) throw new HttpError(400, 'validation', { field: 'price' });
  // kind/file_key: не пришли в теле (старая форма админки) → остаются как в БД; новый товар — physical без архива.
  if (b.kind !== undefined && !['digital', 'physical', 'event', 'diploma', 'book'].includes(b.kind)) throw new HttpError(400, 'validation', { field: 'kind' });
  if (b.event_at !== undefined && b.event_at !== null && b.event_at !== '' && !Number.isFinite(Date.parse(String(b.event_at)))) throw new HttpError(400, 'validation', { field: 'event_at' });
  if (b.age_mark !== undefined && b.age_mark !== null && b.age_mark !== '' && !AGE_MARKS.includes(String(b.age_mark))) throw new HttpError(400, 'validation', { field: 'age_mark' });
  if (b.file_key !== undefined && b.file_key !== null && !fileKeyOk(id, String(b.file_key))) throw new HttpError(400, 'validation', { field: 'file_key' });
  if (b.free_file_key !== undefined && b.free_file_key !== null && !fileKeyOk(id, String(b.free_file_key))) throw new HttpError(400, 'validation', { field: 'free_file_key' });
  if (b.free_until !== undefined && b.free_until !== null && b.free_until !== '' && !Number.isFinite(Date.parse(String(b.free_until)))) throw new HttpError(400, 'validation', { field: 'free_until' });
  if (b.stock_pool !== undefined && b.stock_pool !== null && b.stock_pool !== '' && !markpool.isPool(String(b.stock_pool))) throw new HttpError(400, 'validation', { field: 'stock_pool' });
  const [[prev]] = await db.query(`DECLARE $id AS Utf8; SELECT kind, file_key, free_file_key, free_until, event_at, venue, age_mark, mail_note, marked, stock_pool FROM products WHERE id = $id;`, { $id: db.V.s(id) });
  // Поля акции, как kind/file_key: не пришли в теле → остаются как в БД. free_until хранится в ISO UTC.
  const keep = (v, old) => (v !== undefined && v !== null) ? String(v) : ((prev && old) || '');
  let free_file_key = keep(b.free_file_key, prev && prev.free_file_key);
  let free_until = (b.free_until !== undefined && b.free_until !== null) ? (b.free_until === '' ? '' : new Date(String(b.free_until)).toISOString()) : ((prev && prev.free_until) || '');
  const kind = b.kind !== undefined ? b.kind : (prev && ['digital', 'event', 'diploma', 'book'].includes(prev.kind) ? prev.kind : 'physical');
  // Поля мероприятия: не пришли → как в БД. event_at — ISO UTC.
  let event_at = (b.event_at !== undefined && b.event_at !== null) ? (b.event_at === '' ? '' : new Date(String(b.event_at)).toISOString()) : ((prev && prev.event_at) || '');
  let venue = keep(b.venue, prev && prev.venue).trim().slice(0, 300), age_mark = keep(b.age_mark, prev && prev.age_mark);
  const mail_note = keep(b.mail_note, prev && prev.mail_note).trim().slice(0, 2000); // не пришло в теле → как в БД
  // «Честный знак»: только вещь или книга; не пришло в теле → как в БД.
  const marked = ['physical', 'book'].includes(b.kind !== undefined ? b.kind : (prev && prev.kind) || 'physical') && (b.marked !== undefined ? !!b.marked : !!(prev && prev.marked));
  const stock_pool = (kind === 'physical') ? keep(b.stock_pool, prev && prev.stock_pool) : '';
  let file_key = (b.file_key !== undefined && b.file_key !== null) ? String(b.file_key) : ((prev && prev.file_key) || '');
  const digital = kind === 'digital', event = kind === 'event', diploma = kind === 'diploma';
  // Практикум (диплом): без вариантов, архивов, акции и полей мероприятия — сохраняется пусто, что бы ни пришло.
  if (diploma) { file_key = ''; free_file_key = ''; free_until = ''; event_at = ''; venue = ''; age_mark = ''; }
  const sizes = (digital || event || diploma) ? [] : Array.isArray(b.sizes) ? b.sizes.map(s => String(s).trim()).filter(Boolean) : [];
  const dims = b.dims_cm || {}; const dims_cm = { x: +dims.x || 30, y: +dims.y || 20, z: +dims.z || 3 };
  const images = Array.isArray(b.images) ? b.images.map(String) : [];
  // Варианты: набор размеров = sizes (или '-'); stock задаётся, reserved/preorder_count сохраняются.
  const want = (digital || diploma) ? [] : sizes.length ? sizes : ['-']; // у цифрового товара и практикума вариантов нет (остатка и резерва тоже)
  const stocks = Object.fromEntries((Array.isArray(b.variants) ? b.variants : []).map(v => [String(v.size), Math.max(0, parseInt(v.stock, 10) || 0)]));
  // Одна транзакция: сначала проверка занятых размеров (409 до любой записи), потом products + variants.
  await db.tx(async run => {
    const [have] = await run(`DECLARE $id AS Utf8; SELECT size, stock, reserved, preorder_count FROM variants WHERE product_id = $id;`, { $id: db.V.s(id) });
    const drop = have.filter(h => !want.includes(h.size));
    for (const h of drop) if (h.reserved > 0 || h.preorder_count > 0) throw new HttpError(409, 'size_in_use', { size: h.size });
    await run(`DECLARE $id AS Utf8; DECLARE $title AS Utf8; DECLARE $d AS Utf8; DECLARE $price AS Int32; DECLARE $img AS Json; DECLARE $w AS Int32; DECLARE $dims AS Json;
      DECLARE $sizes AS Json; DECLARE $pa AS Bool; DECLARE $psb AS Utf8; DECLARE $active AS Bool; DECLARE $sort AS Int32; DECLARE $kind AS Utf8; DECLARE $fk AS Utf8; DECLARE $ffk AS Utf8; DECLARE $fu AS Utf8; DECLARE $ea AS Utf8; DECLARE $ve AS Utf8; DECLARE $am AS Utf8; DECLARE $mn AS Utf8; DECLARE $mk AS Bool; DECLARE $sp AS Utf8;
      UPSERT INTO products (id, title, description_md, price, images, weight_g, dims_cm, sizes, preorder_allowed, preorder_ship_by, active, sort, updated_at, kind, file_key, free_file_key, free_until, event_at, venue, age_mark, mail_note, marked, stock_pool)
      VALUES ($id, $title, $d, $price, $img, $w, $dims, $sizes, $pa, $psb, $active, $sort, CurrentUtcTimestamp(), $kind, $fk, $ffk, $fu, $ea, $ve, $am, $mn, $mk, $sp);`,
      { $id: db.V.s(id), $title: db.V.s(title), $d: db.V.s(String(b.description_md || '')), $price: db.V.i(price), $img: db.V.j(images), $w: db.V.i(parseInt(b.weight_g, 10) || 300),
        $dims: db.V.j(dims_cm), $sizes: db.V.j(sizes), $pa: db.V.b(!digital && !event && !diploma && b.preorder_allowed), $psb: db.V.s(String(b.preorder_ship_by || '')), $active: db.V.b(b.active), $sort: db.V.i(parseInt(b.sort, 10) || 0),
        $kind: db.V.s(kind), $fk: db.V.s(file_key), $ffk: db.V.s(free_file_key), $fu: db.V.s(free_until), $ea: db.V.s(event_at), $ve: db.V.s(venue), $am: db.V.s(age_mark), $mn: db.V.s(mail_note), $mk: db.V.b(marked), $sp: db.V.s(stock_pool) });
    for (const h of drop) await run(`DECLARE $id AS Utf8; DECLARE $s AS Utf8; DELETE FROM variants WHERE product_id = $id AND size = $s;`, { $id: db.V.s(id), $s: db.V.s(h.size) });
    for (const s of want) {
      const h = have.find(x => x.size === s);
      await run(`DECLARE $id AS Utf8; DECLARE $s AS Utf8; DECLARE $st AS Int32; DECLARE $r AS Int32; DECLARE $pc AS Int32;
        UPSERT INTO variants (product_id, size, stock, reserved, preorder_count) VALUES ($id, $s, $st, $r, $pc);`,
        { $id: db.V.s(id), $s: db.V.s(s), $st: db.V.i(stocks[s] != null ? stocks[s] : (h ? h.stock : 0)), $r: db.V.i(h ? h.reserved : 0), $pc: db.V.i(h ? h.preorder_count : 0) });
    }
  });
  return orders.getProduct(id, { admin: true });
}

// Сводка главной: только запросы к БД, всё независимое — параллельно. Тяжёлое обслуживание (обезличивание,
// бэкапы книги, чистка waitlist) и синк статусов Яндекс Доставки перенесены в keep-warm пинг (index.js,
// 30.11.2026): здесь они вешали первое открытие админки на ~15 с каждый раз, когда инстанс холодный
// или старше 6 ч (а без триггера — каждый раз).
async function summaryData() {
  const [paid, packed, stats] = await Promise.all([
    orders.listOrders({ status: 'paid' }), orders.listOrders({ status: 'packed' }), orders.productStats(),
  ]);
  const open = [...paid, ...packed].filter(o => o.kind === 'physical'); const mode = ext.yd.mode(); // цифровые, билеты и практикумы не ждут отправки
  return { to_ship: open.length, preorders: open.filter(o => o.is_preorder).length, yd_mode: mode,
    yd_env_mismatch: open.filter(o => o.delivery_mode === 'yandex' && o.yd_env !== mode).length, stats };
}
async function productsList() {
  const [ps, vs] = await db.query(`SELECT * FROM products ORDER BY sort, id; SELECT * FROM variants;`);
  const byPool = {};
  for (const v of vs) (byPool[v.product_id] = byPool[v.product_id] || {})[v.size] = v;
  return ps.map(p => {
    const pool = p.stock_pool ? (byPool[p.stock_pool] || {}) : null;
    return { ...p, kind: ['digital', 'event', 'diploma', 'book'].includes(p.kind) ? p.kind : 'physical', stock_pool: p.stock_pool || '', file_key: p.file_key || '', event_at: p.event_at || '', venue: p.venue || '', age_mark: p.age_mark || '', has_file: !!p.file_key, images: JSON.parse(p.images || '[]'), sizes: JSON.parse(p.sizes || '[]'), dims_cm: JSON.parse(p.dims_cm || '{}'),
      variants: vs.filter(v => v.product_id === p.id).map(v => {
        const pv = pool ? (pool[orders.baseSize(v.size)] || { stock: 0, reserved: 0 }) : v;
        return { size: v.size, stock: pv.stock, reserved: pv.reserved, preorder_count: v.preorder_count };
      }) };
  });
}

async function getPool(id) {
  if (!markpool.isPool(id)) throw new HttpError(400, 'validation', { field: 'id' });
  const [[vs], codes] = await Promise.all([
    db.query(`DECLARE $p AS Utf8; SELECT size, stock, reserved FROM variants WHERE product_id = $p;`, { $p: db.V.s(id) }),
    markpool.list(id),
  ]);
  return { id, variants: vs.map(v => ({ size: v.size, stock: v.stock, reserved: v.reserved, available: Math.max(0, v.stock - v.reserved) })), mark_pool_count: codes.length };
}

async function upsertPool(b) {
  const id = String(b.id || '');
  if (!markpool.isPool(id)) throw new HttpError(400, 'validation', { field: 'id' });
  const list = Array.isArray(b.variants) ? b.variants : [];
  if (!list.length) throw new HttpError(400, 'validation', { field: 'variants' });
  await db.tx(async run => {
    const [have] = await run(`DECLARE $p AS Utf8; SELECT size, reserved FROM variants WHERE product_id = $p;`, { $p: db.V.s(id) });
    for (const v of list) {
      const s = String(v.size || '').trim(); if (!s) continue;
      const st = Math.max(0, parseInt(v.stock, 10) || 0);
      const h = have.find(x => x.size === s);
      await run(`DECLARE $p AS Utf8; DECLARE $s AS Utf8; DECLARE $st AS Int32; DECLARE $r AS Int32;
        UPSERT INTO variants (product_id, size, stock, reserved, preorder_count) VALUES ($p, $s, $st, $r, 0);`,
        { $p: db.V.s(id), $s: db.V.s(s), $st: db.V.i(st), $r: db.V.i(h ? h.reserved : 0) });
    }
  });
  return getPool(id);
}

async function route(a, method, body, q, auth) {
  if (a === 'admin/login') { if (method !== 'POST') throw new HttpError(405, 'method'); return login(body); }
  requireAuth(auth);
  switch (a) {
    case 'admin/summary': return json(200, await summaryData());
    // Вкладка «Заказы» одним вызовом вместо четырёх параллельных: serverless разводил их по разным
    // инстансам, и открытие админки после паузы платило до 4 холодных стартов.
    case 'admin/dashboard': {
      const st = q.status ? String(q.status) : undefined;
      if (st && !ORDER_STATUSES.includes(st)) throw new HttpError(400, 'validation', { field: 'status' });
      const [summary, ords, prods, book] = await Promise.all([summaryData(), orders.listOrders({ status: st }), productsList(), orders.bookOrders()]);
      return json(200, { summary, orders: ords, products: prods, book_orders: book });
    }
    case 'admin/orders': {
      const st = q.status ? String(q.status) : undefined;
      if (st && !ORDER_STATUSES.includes(st)) throw new HttpError(400, 'validation', { field: 'status' });
      return json(200, { orders: await orders.listOrders({ status: st }) });
    }
    case 'admin/order': {
      if (method === 'GET') { const o = await orders.getOrder(String(q.id || '')); return o ? json(200, { order: o }) : json(404, { error: 'no_order' }); }
      const id = String(body.id || '');
      switch (body.action) {
        case 'mark_codes': return json(200, { order: await orders.setMarkCodes(id, body.mark_codes) });
        case 'close_receipt': return json(200, { order: await orders.sendClosing(id) });
        case 'next': { const cur = await orders.getOrder(id); if (!cur) throw new HttpError(404, 'no_order'); const to = orders.nextStatus(cur); if (!to) throw new HttpError(409, 'bad_transition'); return json(200, { order: await orders.transition(id, to) }); }
        case 'cancel': return json(200, { order: await orders.cancel(id) });
        case 'retry_yd': return json(200, { order: await orders.retryYd(id) });
        case 'note': return json(200, { order: await orders.setNote(id, body.note) });
        // Живая проверка письма с билетом: собирает PDF по заказу и шлёт на OWNER_EMAIL (не покупателю).
        case 'ticket_test': { const o = await orders.getOrder(id); if (!o) throw new HttpError(404, 'no_order');
          const t = { number: o.id, product: o.product_id, title: o.product_title, event_at: o.product ? o.product.event_at : '', venue: o.product ? o.product.venue : '', age_mark: o.product ? o.product.age_mark : '', qty: o.qty, price_item: o.price_item, total: o.total };
          const pdf = await require('./ticket').build(t);
          await require('./ext').mail.send({ to: process.env.OWNER_EMAIL, ...require('./mail').tplCustomerTicket(o), subject: `[ТЕСТ] Билет — заказ ${o.id}`, attachments: [{ filename: `bilet-${o.id}.pdf`, content: pdf, contentType: 'application/pdf' }] });
          return json(200, { ok: true }); }
        default: throw new HttpError(400, 'bad_action');
      }
    }
    case 'admin/book_orders': return json(200, { orders: await orders.bookOrders() });
    case 'admin/products': return json(200, { products: await productsList() });
    case 'admin/product': {
      if (method === 'GET') { const p = await orders.getProduct(String(q.id || ''), { admin: true }); return p ? json(200, { product: p }) : json(404, { error: 'no_product' }); }
      return json(200, { product: await upsertProduct(body) });
    }
    // Архив цифрового товара: presigned PUT в закрытый d/<id>/ (публично открыт только p/*). Ключ потом сохраняется через admin/product.
    case 'admin/file': {
      if (method !== 'POST') throw new HttpError(405, 'method');
      const pid = String(body.product_id || ''); if (!SLUG_RE.test(pid)) throw new HttpError(400, 'validation', { field: 'product_id' });
      const key = `d/${pid}/${crypto.randomBytes(6).toString('hex')}.zip`;
      return json(200, { key, put_url: s3.presignPut(key, 'application/zip', 600), content_type: 'application/zip' });
    }
    case 'admin/photo': {
      if (method === 'POST') {
        const pid = String(body.product_id || ''); if (!SLUG_RE.test(pid)) throw new HttpError(400, 'validation', { field: 'product_id' });
        const ct = body.content_type === 'image/png' ? 'image/png' : 'image/jpeg';
        const key = `p/${pid}/${crypto.randomBytes(6).toString('hex')}.${ct === 'image/png' ? 'png' : 'jpg'}`;
        return json(200, { key, put_url: s3.presignPut(key, ct, 600), public_url: s3.publicUrl(key), content_type: ct });
      }
      if (method === 'DELETE') { const key = String(body.key || ''); if (!PHOTO_KEY_RE.test(key)) throw new HttpError(400, 'validation', { field: 'key' }); await s3.deleteObject(key); return json(200, { ok: true }); }
      throw new HttpError(405, 'method');
    }
    // Заявки «сообщите, когда будет ещё» по товару; DELETE {product_id, email} — убрать одну
    case 'admin/waitlist': {
      if (method === 'DELETE') { await waitlist.remove(body.product_id, body.email); return json(200, { ok: true }); }
      return json(200, { waitlist: await waitlist.list(q.product_id) });
    }
    // Пул заготовок (print-on-demand): GET ?id=pool:white — остатки пула; POST {id, variants:[{size,stock}]} — задать остатки
    case 'admin/pool': {
      if (method === 'GET') return json(200, { pool: await getPool(String(q.id || '')) });
      if (method === 'POST') return json(200, { pool: await upsertPool(body) });
      throw new HttpError(405, 'method');
    }
    // Пул кодов ЧЗ на товар: GET ?product_id — список; POST {product_id, codes} — добавить (текст, по коду на строку); DELETE {product_id, code} — убрать
    case 'admin/mark_pool': {
      if (method === 'DELETE') { await markpool.remove(body.product_id, body.code); return json(200, { ok: true }); }
      if (method === 'POST') return json(200, await markpool.add(String(body.product_id || ''), body.codes));
      return json(200, { codes: await markpool.list(String(q.product_id || '')) });
    }
    case 'admin/subscribers': { const [l, bp] = await Promise.all([subscribers.list(), subscribers.byProduct()]); return json(200, { count: l.length, subscribers: l, by_product: bp }); }
    // {subject, body, test:true} — только на OWNER_EMAIL; иначе порция до 25 подписчиков с offset, первый вызов без mailing_id создаёт запись журнала
    case 'admin/mailing': { if (method !== 'POST') throw new HttpError(405, 'method'); return json(200, await subscribers.sendMailing(body)); }
    case 'admin/mailings': return json(200, { mailings: await subscribers.listMailings() });
    // Клиенты — сводка по orders, ключ e-mail; subscribed — есть в subscribers (можно писать)
    case 'admin/clients': return json(200, { clients: await clients.listClients() });
    // Письма от клиентов из ящика REPLY_TO (IMAP); 503 imap_unavailable — нет пароля или Яндекс недоступен
    case 'admin/inbox': return json(200, await inbox.list());
    case 'admin/letter': return json(200, await inbox.get(parseInt(q.uid, 10) || 0));
    case 'admin/reply': { if (method !== 'POST') throw new HttpError(405, 'method'); return json(200, await inbox.reply(parseInt(body.uid, 10) || 0, body.text)); }
    // Статьи «нехудожественных текстов»: GET ?id — одна (включая черновики), POST — сохранить, DELETE {id} — удалить
    case 'admin/articles': return json(200, { articles: await articles.list({ admin: true }) });
    case 'admin/article': {
      if (method === 'GET') { const a = await articles.get(String(q.id || ''), { admin: true }); return a ? json(200, { article: a }) : json(404, { error: 'no_article' }); }
      if (method === 'DELETE') { await articles.remove(body.id); return json(200, { ok: true }); }
      return json(200, { article: await articles.upsert(body) });
    }
    // Комментарии «Сошл пруф» (/jobcenter/): GET — список, DELETE {id} — удалить
    case 'admin/comments': {
      if (method === 'DELETE') { await comments.remove(body.id || q.id); return json(200, { ok: true }); }
      return json(200, { comments: await comments.list() });
    }
    default: return json(404, { error: 'not_found' });
  }
}
module.exports = { route };

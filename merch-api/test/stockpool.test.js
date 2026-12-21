// Общий пул заготовок (2026-12-21): единый счётчик остатков/резервов между принтами одного цвета
// и подбор КИЗ строго по GTIN размера из общего mark_pool.
require('./_env');
const test = require('node:test'); const assert = require('node:assert');
const db = require('../lib/ydb');
const ext = require('../lib/ext');
const orders = require('../lib/orders');
const { handler } = require('../index');

const ev = (a, { method = 'GET', body, headers = {}, q = {} } = {}) => ({
  httpMethod: method, queryStringParameters: { a, ...q }, headers,
  body: body ? JSON.stringify(body) : undefined, isBase64Encoded: false,
});
const body = r => JSON.parse(r.body);

const POOL = 'pool:white';
const P1 = 'test-sp-plain', P2 = 'test-sp-twoaxis';
const CODE_S = '0104670369003002215TESTPOOLCODE0S';
const CODE_L = '0104670369003026215TESTPOOLCODE0L';
const auth = { 'x-admin-token': null };
const createdOrders = [];

// Стабы внешних сервисов (Т-Банк, Яндекс Доставка, почта)
let paySeq = 1;
const origInit = ext.tbank.init, origClosing = ext.tbank.closingReceipt, origYdQuote = ext.yd.quote, origYdMode = ext.yd.mode, origMail = ext.mail.send;
let lastClosingItems = null;

test.before(async () => {
  ext.yd.mode = () => 'off';
  ext.yd.quote = async () => ({ price_rub: 400, days: 2 });
  ext.tbank.init = async ({ orderId }) => ({ paymentId: 'PAY-' + (paySeq++), paymentUrl: 'https://pay.test/' + orderId });
  ext.tbank.closingReceipt = async (_pid, _email, items) => { lastClosingItems = items; return { Success: true }; };
  ext.mail.send = async () => ({ ok: true });

  const login = await handler(ev('admin/login', { method: 'POST', body: { password: process.env.ADMIN_PASSWORD } }));
  auth['x-admin-token'] = body(login).token;

  // Задаём пул pool:white: S=2, L=1
  const rPool = await handler(ev('admin/pool', { method: 'POST', headers: auth, body: { id: POOL, variants: [{ size: 'S', stock: 2 }, { size: 'L', stock: 1 }] } }));
  assert.equal(rPool.statusCode, 200);

  // Создаём два товара на общем пуле: один с обычными размерами, второй с «Цвет / Размер»
  for (const p of [
    { id: P1, title: 'Тест белый 1', price: 1000, sizes: ['S', 'L'], active: true, marked: true, stock_pool: POOL, preorder_allowed: false },
    { id: P2, title: 'Тест белый 2', price: 1200, sizes: ['Каберне / S', 'Каберне / L', 'Туман / L'], active: true, marked: true, stock_pool: POOL, preorder_allowed: false },
  ]) {
    const r = await handler(ev('admin/product', { method: 'POST', headers: auth, body: p }));
    assert.equal(r.statusCode, 200);
  }
  await db.query(`DECLARE $p AS Utf8; DELETE FROM mark_pool WHERE product_id = $p;`, { $p: db.V.s(POOL) });
  const rMp = await handler(ev('admin/mark_pool', { method: 'POST', headers: auth, body: { product_id: POOL, codes: [CODE_S, CODE_L].join('\n') } }));
  assert.equal(rMp.statusCode, 200);
});

test.after(async () => {
  ext.tbank.init = origInit; ext.tbank.closingReceipt = origClosing; ext.yd.quote = origYdQuote; ext.yd.mode = origYdMode; ext.mail.send = origMail;
  for (const id of createdOrders) await db.query(`DECLARE $id AS Utf8; DELETE FROM orders WHERE id = $id;`, { $id: db.V.s(id) });
  for (const p of [P1, P2, POOL]) {
    await db.query(`DECLARE $p AS Utf8; DELETE FROM mark_pool WHERE product_id = $p; DELETE FROM variants WHERE product_id = $p; DELETE FROM products WHERE id = $p;`, { $p: db.V.s(p) });
  }
  (await db.getDriver()).destroy();
});

test('общий пул: оба товара видят один остаток, резерв/оплата списывают везде, КИЗ берётся по GTIN размера', async () => {
  // 1. В каталоге оба видят L=1 и S=2
  const cat = body(await handler(ev('catalog')));
  const c1 = cat.products.find(x => x.id === P1);
  const c2 = cat.products.find(x => x.id === P2);
  assert.equal(c1.variants.find(v => v.size === 'L').available, 1);
  assert.equal(c2.variants.find(v => v.size === 'Каберне / L').available, 1);
  assert.equal(c2.variants.find(v => v.size === 'Туман / L').available, 1);

  // 2. Покупатель оформляет заказ на P2 «Каберне / L» (qty=1)
  const ordRes = await handler(ev('order', {
    method: 'POST',
    body: { product_id: P2, size: 'Каберне / L', qty: 1, name: 'Иван Тестов', phone: '+79991112233', email: 't@example.com', address_text: 'Москва, ул. Тестовая, д. 1', offer: true, consent: true },
  }));
  assert.equal(ordRes.statusCode, 200);
  const o1 = body(ordRes); createdOrders.push(o1.id);

  // 3. Сразу после резерва на P1 и P2 (и Каберне / L, и Туман / L) стало 0, повторный заказ на P1 L → 409 sold_out
  const p1Now = body(await handler(ev('product', { q: { s: P1 } }))).product;
  assert.equal(p1Now.variants.find(v => v.size === 'L').available, 0);
  assert.equal(p1Now.variants.find(v => v.size === 'S').available, 2);
  const failOrd = await handler(ev('order', {
    method: 'POST',
    body: { product_id: P1, size: 'L', qty: 1, name: 'Пётр Тестов', phone: '+79991112234', email: 't2@example.com', address_text: 'Москва, ул. Тестовая, д. 2', offer: true, consent: true },
  }));
  assert.equal(failOrd.statusCode, 409);
  assert.equal(body(failOrd).error, 'sold_out');

  // 4. Отмена неоплаченного заказа возвращает L=1 обратно всем
  const cancelRes = await handler(ev('admin/order', { method: 'POST', headers: auth, body: { id: o1.id, action: 'cancel' } }));
  assert.equal(cancelRes.statusCode, 200);
  const p1Back = body(await handler(ev('product', { q: { s: P1 } }))).product;
  assert.equal(p1Back.variants.find(v => v.size === 'L').available, 1);

  // 5. Новый заказ на P2 «Туман / L» → оплата → packed → shipped → закрывающий чек берёт CODE_L (GTIN L), а не CODE_S!
  const ordRes2 = await handler(ev('order', {
    method: 'POST',
    body: { product_id: P2, size: 'Туман / L', qty: 1, name: 'Иван Тестов', phone: '+79991112233', email: 't@example.com', address_text: 'Москва, ул. Тестовая, д. 1', offer: true, consent: true },
  }));
  assert.equal(ordRes2.statusCode, 200);
  const o2 = body(ordRes2); createdOrders.push(o2.id);

  const paid = await orders.confirmPaid(o2.id, 'PAY-OK', 1600);
  assert.equal(paid.ok, true);

  // Остаток L теперь 0 везде (stock=0, reserved=0)
  const poolAfterPay = body(await handler(ev('admin/pool', { headers: auth, q: { id: POOL } }))).pool;
  assert.equal(poolAfterPay.variants.find(v => v.size === 'L').stock, 0);
  assert.equal(poolAfterPay.variants.find(v => v.size === 'L').reserved, 0);

  // packed → shipped
  assert.equal((await handler(ev('admin/order', { method: 'POST', headers: auth, body: { id: o2.id, action: 'next' } }))).statusCode, 200);
  const ship = await handler(ev('admin/order', { method: 'POST', headers: auth, body: { id: o2.id, action: 'next' } }));
  assert.equal(ship.statusCode, 200);
  assert.equal(lastClosingItems.length, 1);
  assert.equal(lastClosingItems[0].mark_code, CODE_L);

  // В пуле остался ровно CODE_S
  const mpLeft = body(await handler(ev('admin/mark_pool', { headers: auth, q: { product_id: POOL } }))).codes;
  assert.deepEqual(mpLeft.map(x => x.code), [CODE_S]);
});

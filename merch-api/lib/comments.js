// «Сошл пруф» (/jobcenter/): публичные комментарии с проверкой hrCAPTCHA.
// Таблица jobcenter_comments создаётся лениво при первом обращении, если ещё не создана.
const crypto = require('crypto');
const db = require('./ydb');
const { HttpError } = require('./util');

let tableReady = false;
async function ensureTable() {
  if (tableReady) return;
  const d = await db.getDriver();
  try {
    await d.queryClient.do({
      fn: async s => {
        await s.execute({
          text: 'CREATE TABLE IF NOT EXISTS jobcenter_comments (id Utf8, name Utf8, company Utf8, body Utf8, created_at Timestamp, PRIMARY KEY (id));',
        });
      },
    });
  } catch (e) {
    if (!/already exists/i.test(String(e && e.message))) throw e;
  }
  tableReady = true;
}

const mapRow = r => ({
  id: r.id,
  name: r.name || '',
  company: r.company || '',
  body: r.body || '',
  created_at: r.created_at ? new Date(r.created_at).toISOString() : null,
});

async function list() {
  await ensureTable();
  const [rows] = await db.query(
    'SELECT id, name, company, body, created_at FROM jobcenter_comments ORDER BY created_at DESC LIMIT 100;'
  );
  return rows.map(mapRow);
}

async function add(b) {
  await ensureTable();
  // Honeypot против примитивных ботов
  if (b.website && String(b.website).trim()) {
    return { id: 'ok', name: '', company: '', body: '', created_at: new Date().toISOString() };
  }
  if (b.hrcaptcha !== true) {
    throw new HttpError(400, 'validation', { field: 'hrcaptcha' });
  }
  const name = String(b.name || '').trim().replace(/\s+/g, ' ');
  const company = String(b.company || '').trim().replace(/\s+/g, ' ').slice(0, 100);
  const body = String(b.body || '').trim();
  if (!name || name.length > 80) throw new HttpError(400, 'validation', { field: 'name' });
  if (body.length < 2 || body.length > 1500) throw new HttpError(400, 'validation', { field: 'body' });

  const id = Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex');
  const now = new Date();
  await db.query(
    `DECLARE $id AS Utf8; DECLARE $n AS Utf8; DECLARE $c AS Utf8; DECLARE $b AS Utf8; DECLARE $t AS Timestamp;
     UPSERT INTO jobcenter_comments (id, name, company, body, created_at) VALUES ($id, $n, $c, $b, $t);`,
    { $id: db.V.s(id), $n: db.V.s(name), $c: db.V.s(company), $b: db.V.s(body), $t: db.V.ts(now) }
  );
  return { id, name, company, body, created_at: now.toISOString() };
}

async function remove(id) {
  await ensureTable();
  await db.query('DECLARE $id AS Utf8; DELETE FROM jobcenter_comments WHERE id = $id;', { $id: db.V.s(String(id || '')) });
}

module.exports = { list, add, remove };

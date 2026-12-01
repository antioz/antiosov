// Статьи «нехудожественных текстов» (2026-11-30): создаются в админке, хранятся в YDB, сайт рисует
// страницу /nonfiction/text/?s=<id> и подтягивает список в оглавление /nonfiction/ (публичные маршруты
// `nonfiction`/`article` в index.js). body_md — простой текст, правила разметки — nonfiction/text/article.js.
const db = require('./ydb');
const { HttpError } = require('./util');

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,60}$/;
const row = a => ({ id: a.id, title: a.title, subtitle: a.subtitle || '', body_md: a.body_md || '', active: !!a.active,
  sort: a.sort || 0, created_at: a.created_at ? new Date(a.created_at).toISOString() : null, updated_at: a.updated_at ? new Date(a.updated_at).toISOString() : null });

async function list({ admin = false } = {}) {
  const [rows] = await db.query(admin
    ? `SELECT * FROM articles ORDER BY sort, created_at DESC;`
    : `SELECT * FROM articles WHERE active = true ORDER BY sort, created_at DESC;`);
  return rows.map(row);
}

async function get(id, { admin = false } = {}) {
  const [[a]] = await db.query(`DECLARE $id AS Utf8; SELECT * FROM articles WHERE id = $id;`, { $id: db.V.s(String(id || '')) });
  return a && (admin || a.active) ? row(a) : null;
}

async function upsert(b) {
  const id = String(b.id || '').trim(); if (!SLUG_RE.test(id)) throw new HttpError(400, 'validation', { field: 'id' });
  const title = String(b.title || '').trim(); if (!title || title.length > 200) throw new HttpError(400, 'validation', { field: 'title' });
  const body_md = String(b.body_md || ''); if (!body_md.trim()) throw new HttpError(400, 'validation', { field: 'body_md' });
  if (body_md.length > 400000) throw new HttpError(400, 'validation', { field: 'body_md', reason: 'too_long' });
  const [[prev]] = await db.query(`DECLARE $id AS Utf8; SELECT created_at FROM articles WHERE id = $id;`, { $id: db.V.s(id) });
  await db.query(`DECLARE $id AS Utf8; DECLARE $t AS Utf8; DECLARE $s AS Utf8; DECLARE $b AS Utf8; DECLARE $a AS Bool; DECLARE $so AS Int32; DECLARE $c AS Timestamp;
    UPSERT INTO articles (id, title, subtitle, body_md, active, sort, created_at, updated_at) VALUES ($id, $t, $s, $b, $a, $so, $c, CurrentUtcTimestamp());`,
  { $id: db.V.s(id), $t: db.V.s(title), $s: db.V.s(String(b.subtitle || '').trim().slice(0, 300)), $b: db.V.s(body_md),
    $a: db.V.b(!!b.active), $so: db.V.i(parseInt(b.sort, 10) || 0), $c: db.V.ts(prev && prev.created_at ? prev.created_at : new Date()) });
  return get(id, { admin: true });
}

async function remove(id) {
  await db.query(`DECLARE $id AS Utf8; DELETE FROM articles WHERE id = $id;`, { $id: db.V.s(String(id || '')) });
}

module.exports = { list, get, upsert, remove };

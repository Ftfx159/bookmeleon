// Reads bookmarks from a private copy of places.sqlite, then deletes the copy. History in that file is never read.
const fs = require('node:fs'), path = require('node:path'), { DatabaseSync } = require('node:sqlite'), { fromFirefox } = require('../time');
const NAMES = { menu________: 'Bookmarks Menu', toolbar_____: 'Bookmarks Toolbar', unfiled_____: 'Other Bookmarks', mobile______: 'Mobile Bookmarks' };
const sig = (f) => { try { const s = fs.statSync(f); return `${s.size}:${s.mtimeMs}`; } catch { return ''; } };
const state = (profile) => (fs.existsSync(path.join(profile, 'places.sqlite')) ? 'ready' : 'empty');

function copy(profile, dir) {
  const files = ['places.sqlite', 'places.sqlite-wal'], from = files.map((f) => path.join(profile, f));
  for (let i = 0; i < 5; i++) {
    const before = from.map(sig).join('|');
    for (const f of files) fs.rmSync(path.join(dir, f), { force: true });
    from.forEach((f, n) => { if (fs.existsSync(f)) fs.copyFileSync(f, path.join(dir, files[n])); });
    if (from.map(sig).join('|') === before) return path.join(dir, files[0]);
  }
  throw Object.assign(new Error('Firefox was busy saving.'), { code: 'BUSY' });
}
function rows(file) {
  const db = new DatabaseSync(file);
  try {
    if (db.prepare('PRAGMA quick_check(1)').get().quick_check !== 'ok') throw Object.assign(new Error('The copy was not complete.'), { code: 'BUSY' });
    const has = db.prepare('PRAGMA table_info(moz_places)').all().some((c) => c.name === 'description');
    const q = db.prepare(`SELECT b.id, b.type, b.parent, b.position, b.title, b.dateAdded, b.lastModified, b.guid, p.url, ${has ? 'p.description' : 'NULL'} AS description FROM moz_bookmarks b LEFT JOIN moz_places p ON p.id = b.fk`);
    q.setReadBigInts(true);
    return q.all();
  } finally { db.close(); }
}
function read(profile, temp) {
  if (state(profile) === 'empty') return { state: 'empty', items: [] };
  fs.mkdirSync(temp, { recursive: true });
  const dir = fs.mkdtempSync(path.join(temp, 'ff-'));
  let all; try { all = rows(copy(profile, dir)); } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
  const by = new Map(all.map((r) => [r.id, r])), tags = new Map(), items = [];
  /** folder names from the top, or null for tags and other hidden parts */
  const memo = new Map();
  const where = (id) => {
    if (memo.has(id)) return memo.get(id);
    const chain = []; let r = by.get(id), top = null, seen = 0;
    while (r && seen++ < 200) { if (r.guid === 'root________') break; chain.push(r); top = r; r = by.get(r.parent); }
    const v = top && NAMES[top.guid] && r ? chain.reverse().map((x, i) => (i ? String(x.title ?? '') : NAMES[x.guid])) : null;
    memo.set(id, v); return v;
  };
  const tagRoot = all.find((r) => r.guid === 'tags________')?.id;
  for (const r of all) if (r.type === 1n && r.url) { const f = by.get(r.parent); if (f && tagRoot !== undefined && f.parent === tagRoot) { if (!tags.has(r.url)) tags.set(r.url, []); tags.get(r.url).push(String(f.title ?? '')); } }
  for (const r of all) {
    if (r.type !== 1n || !r.url || r.url.startsWith('place:')) continue;
    const folder = where(r.parent); if (!folder) continue;
    items.push({ nativeId: r.guid || `id:${r.id}`, url: r.url, title: String(r.title ?? ''), folder, position: Number(r.position ?? 0), addedAt: fromFirefox(r.dateAdded), modifiedAt: fromFirefox(r.lastModified), description: r.description || null, tags: (tags.get(r.url) || []).filter(Boolean).sort() });
  }
  return { state: 'ready', items };
}
module.exports = { read, state, files: ['places.sqlite', 'places.sqlite-wal'] };

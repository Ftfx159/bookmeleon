// Saved page text and website icons. They live in their own file next to the library, so backups of the library stay small.
const zlib = require('node:zlib'), fs = require('node:fs'), path = require('node:path'), { compare, norm } = require('./compare'), DAY = 86400000, VERSIONS = 30;
const TABLES = `CREATE TABLE IF NOT EXISTS pages.page (id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, saved_at INTEGER NOT NULL, h1 TEXT, lang TEXT, words INTEGER NOT NULL, body BLOB NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS pages.version (id INTEGER PRIMARY KEY, uid TEXT NOT NULL, seen_at INTEGER NOT NULL, h1 TEXT, words INTEGER NOT NULL, body BLOB NOT NULL) STRICT; CREATE INDEX IF NOT EXISTS pages.v_uid ON version(uid);
CREATE TABLE IF NOT EXISTS pages.icon (host TEXT PRIMARY KEY, type TEXT, data BLOB, checked_at INTEGER NOT NULL) STRICT;
CREATE VIRTUAL TABLE IF NOT EXISTS pages.fts_copy USING fts5(text, content='', contentless_delete=1, tokenize="unicode61 remove_diacritics 2");`;
/** Joins the file to the open library. A damaged one is put aside and started again: it can always be downloaded again. */
function attach(raw, file) {
  const at = file === ':memory:' ? file : path.join(path.dirname(file), 'pages.db'), open = () => { raw.prepare('ATTACH ? AS pages').run(at); raw.exec(`PRAGMA pages.journal_mode=WAL; PRAGMA pages.synchronous=NORMAL; ${TABLES}`); raw.prepare('SELECT count(*) FROM pages.page').get(); raw.prepare("SELECT rowid FROM pages.fts_copy WHERE fts_copy MATCH 'a' LIMIT 1").get(); };
  try { open(); } catch { try { raw.exec('DETACH pages'); } catch {} for (const x of ['', '-wal', '-shm']) if (fs.existsSync(at + x)) fs.renameSync(at + x, `${at}.damaged-${Date.now()}${x}`); open(); }
}
/** Chinese and Japanese have no spaces, so every sign is indexed as its own word */
const spaced = (t) => t.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu, ' $& ').replace(/\s+/g, ' ').trim();
const count = (t) => (t.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+/gu) || []).length, MOST = 60000;
const unpack = (r) => JSON.parse(zlib.inflateRawSync(r.body, { maxOutputLength: 4 * 1048576 }).toString('utf8'));
/** Keeps the readable text of a page. A nearly empty page (an error, a login) never replaces a good copy. */
function save(db, uid, page, now = Date.now()) {
  const blocks = []; let n = 0; for (const b of page.blocks) { if (n >= MOST) break; const t = b.t.slice(0, MOST - n); n += t.length; blocks.push(b.h ? { h: 1, t } : { t }); }
  const text = blocks.map((b) => b.t).join('\n'), words = count(text), old = db.get('SELECT id, saved_at, h1, words, body FROM pages.page WHERE uid=?', uid); if (words < 30 || (old && words < old.words * 0.2)) return false;
  const body = zlib.deflateRawSync(JSON.stringify(blocks)); if (old && Buffer.compare(old.body, body) === 0) { db.run('UPDATE pages.page SET saved_at=? WHERE id=?', now, old.id); return false; }
  db.tx(() => { if (old) { keep(db, uid, old, page, blocks, now); db.run('DELETE FROM pages.fts_copy WHERE rowid=?', old.id); } db.run('INSERT INTO pages.page(uid,saved_at,h1,lang,words,body) VALUES (?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET saved_at=excluded.saved_at, h1=excluded.h1, lang=excluded.lang, words=excluded.words, body=excluded.body', uid, now, page.h1 || null, page.lang || null, words, body); db.run('INSERT INTO pages.fts_copy(rowid,text) SELECT id, ? FROM pages.page WHERE uid=?', spaced(text), uid); }); return true;
}
/** Before new text takes its place, the old text becomes an earlier version. Dates, counters and tiny changes do not make one, and there is at most one a day. */
function keep(db, uid, old, page, blocks, now) {
  const last = db.get('SELECT max(seen_at) t FROM pages.version WHERE uid=?', uid).t; if (last && now - last < DAY) return; let was; try { was = unpack(old); } catch { return; }
  const copy = (l) => l.map((b) => ({ t: b.t })), d = compare({ h1: old.h1 || '', blocks: copy(was) }, { h1: page.h1 || '', blocks: copy(blocks) }); if (d.plus + d.minus < 3 && !d.heading) return;
  db.run('INSERT INTO pages.version(uid,seen_at,h1,words,body) VALUES (?,?,?,?,?)', uid, old.saved_at, old.h1, old.words, old.body); db.run('DELETE FROM pages.version WHERE uid=? AND id NOT IN (SELECT id FROM pages.version WHERE uid=? ORDER BY id DESC LIMIT ?)', uid, uid, VERSIONS);
}
const versions = (db, uid) => db.all('SELECT id, seen_at, words FROM pages.version WHERE uid=? ORDER BY id DESC', uid);
/** An earlier version next to the newest text, paragraph by paragraph */
function version(db, uid, id) {
  const v = db.get('SELECT * FROM pages.version WHERE uid=? AND id=?', uid, id), now = read(db, uid); if (!v || !now) return null; let was; try { was = unpack(v); } catch { return null; }
  return { id: v.id, seen_at: v.seen_at, h1: v.h1, words: v.words, blocks: was, changes: weave(was, now.blocks) };
}
/** Both texts in reading order: what stayed, what went ("out") and what came ("in") */
function weave(a, b) {
  const x = a.map((i) => norm(i.t)), y = b.map((i) => norm(i.t)), out = []; let s = 0, e = 0; while (s < x.length && s < y.length && x[s] === y[s]) s++; while (e < x.length - s && e < y.length - s && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
  const n = x.length - s - e, m = y.length - s - e, same = (i) => out.push({ ...b[i] }); for (let i = 0; i < s; i++) same(i);
  if (n * m > 4e6) { for (let i = 0; i < n; i++) out.push({ ...a[s + i], c: 'out' }); for (let j = 0; j < m; j++) out.push({ ...b[s + j], c: 'in' }); } else { // the longest common row of paragraphs
    const w = m + 1, t = new Uint16Array((n + 1) * w); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = x[s + i] === y[s + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    let i = 0, j = 0; while (i < n || j < m) if (i < n && j < m && x[s + i] === y[s + j]) { same(s + j); i++; j++; } else if (i < n && (j >= m || t[(i + 1) * w + j] >= t[i * w + j + 1])) out.push({ ...a[s + i++], c: 'out' }); else out.push({ ...b[s + j++], c: 'in' });
  }
  for (let i = b.length - e; i < b.length; i++) same(i); return out;
}
function drop(db, uid) { db.run('DELETE FROM pages.version WHERE uid=?', uid); const p = db.get('SELECT id FROM pages.page WHERE uid=?', uid); if (p) { db.run('DELETE FROM pages.fts_copy WHERE rowid=?', p.id); db.run('DELETE FROM pages.page WHERE id=?', p.id); } }
/** Copies whose bookmark is gone, and icons nobody needs */
function tidy(db) { db.tx(() => { for (const p of db.all('SELECT uid FROM pages.page WHERE uid NOT IN (SELECT uid FROM bookmark)')) drop(db, p.uid); db.run('DELETE FROM pages.icon WHERE host NOT IN (SELECT host FROM bookmark WHERE host IS NOT NULL)'); }); }
function read(db, uid) { const p = db.get('SELECT * FROM pages.page WHERE uid=?', uid); if (!p) return null; try { return { saved_at: p.saved_at, h1: p.h1, lang: p.lang, words: p.words, blocks: unpack(p) }; } catch { return null; } }
/** The place in the saved text where a searched word stands */
function snippet(db, uid, terms) {
  const p = db.get('SELECT body FROM pages.page WHERE uid=?', uid); if (!p) return null; let text; try { text = unpack(p).map((b) => b.t).join(' '); } catch { return null; }
  const low = text.toLowerCase(); for (const t of terms) { const i = low.indexOf(t.toLowerCase()); if (i >= 0) { const a = Math.max(0, i - 40), s = text.slice(a, i + t.length + 110); return (a ? '…' + s.replace(/^\S*\s/, (x) => (a + x.length <= i ? '' : x)) : s).toWellFormed(); } } return null;
}
module.exports = { attach, save, drop, tidy, read, snippet, spaced, versions, version, weave };

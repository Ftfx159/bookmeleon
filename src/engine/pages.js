// Saved page text and website icons. They live in their own file next to the library, so backups of the library stay small.
const zlib = require('node:zlib'), fs = require('node:fs'), path = require('node:path');
const TABLES = `CREATE TABLE IF NOT EXISTS pages.page (id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, saved_at INTEGER NOT NULL, h1 TEXT, lang TEXT, words INTEGER NOT NULL, body BLOB NOT NULL) STRICT;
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
  const text = blocks.map((b) => b.t).join('\n'), words = count(text), old = db.get('SELECT id, words, body FROM pages.page WHERE uid=?', uid); if (words < 30 || (old && words < old.words * 0.2)) return false;
  const body = zlib.deflateRawSync(JSON.stringify(blocks)); if (old && Buffer.compare(old.body, body) === 0) { db.run('UPDATE pages.page SET saved_at=? WHERE id=?', now, old.id); return false; }
  db.tx(() => { if (old) db.run('DELETE FROM pages.fts_copy WHERE rowid=?', old.id); db.run('INSERT INTO pages.page(uid,saved_at,h1,lang,words,body) VALUES (?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET saved_at=excluded.saved_at, h1=excluded.h1, lang=excluded.lang, words=excluded.words, body=excluded.body', uid, now, page.h1 || null, page.lang || null, words, body); db.run('INSERT INTO pages.fts_copy(rowid,text) SELECT id, ? FROM pages.page WHERE uid=?', spaced(text), uid); }); return true;
}
function drop(db, uid) { const p = db.get('SELECT id FROM pages.page WHERE uid=?', uid); if (p) { db.run('DELETE FROM pages.fts_copy WHERE rowid=?', p.id); db.run('DELETE FROM pages.page WHERE id=?', p.id); } }
/** Copies whose bookmark is gone, and icons nobody needs */
function tidy(db) { db.tx(() => { for (const p of db.all('SELECT uid FROM pages.page WHERE uid NOT IN (SELECT uid FROM bookmark)')) drop(db, p.uid); db.run('DELETE FROM pages.icon WHERE host NOT IN (SELECT host FROM bookmark WHERE host IS NOT NULL)'); }); }
function read(db, uid) { const p = db.get('SELECT * FROM pages.page WHERE uid=?', uid); if (!p) return null; try { return { saved_at: p.saved_at, h1: p.h1, lang: p.lang, words: p.words, blocks: unpack(p) }; } catch { return null; } }
/** The place in the saved text where a searched word stands */
function snippet(db, uid, terms) {
  const p = db.get('SELECT body FROM pages.page WHERE uid=?', uid); if (!p) return null; let text; try { text = unpack(p).map((b) => b.t).join(' '); } catch { return null; }
  const low = text.toLowerCase(); for (const t of terms) { const i = low.indexOf(t.toLowerCase()); if (i >= 0) { const a = Math.max(0, i - 40), s = text.slice(a, i + t.length + 110); return (a ? '…' + s.replace(/^\S*\s/, (x) => (a + x.length <= i ? '' : x)) : s).toWellFormed(); } } return null;
}
module.exports = { attach, save, drop, tidy, read, snippet, spaced };

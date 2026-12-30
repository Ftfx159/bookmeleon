// Copies of the library: made daily, checked, thinned out, and restored without losing the current one.
const fs = require('node:fs'), path = require('node:path'), { backup, DatabaseSync } = require('node:sqlite'), { Db, STEPS } = require('./db');
const DAY = 86400000, NAME = /^library-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)(-before)?\.db$/, two = (n) => String(n).padStart(2, '0');
const stamp = (t) => { const d = new Date(t); return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`; };
/** Is this a sound library of ours? Returns its size, or null. */
function look(file) {
  let d; try { d = new DatabaseSync(file, { readOnly: true }); d.exec('PRAGMA trusted_schema=OFF'); const v = Number(d.prepare('PRAGMA user_version').get().user_version); if (v < 1 || v > STEPS.length || d.prepare(`SELECT 1 FROM sqlite_schema WHERE type IN ('trigger','view')`).get() || d.prepare('PRAGMA quick_check').get().quick_check !== 'ok') return null; return { bookmarks: Number(d.prepare('SELECT count(*) n FROM bookmark WHERE trashed_at IS NULL').get().n) }; } catch { return null; } finally { try { d?.close(); } catch {} }
}
async function make(db, dir, { now = Date.now(), before = false } = {}) {
  fs.mkdirSync(dir, { recursive: true }); const file = path.join(dir, `library-${stamp(now)}${before ? '-before' : ''}.db`), tmp = file + '.tmp'; fs.rmSync(tmp, { force: true });
  await backup(db.raw, tmp); const d = new DatabaseSync(tmp); d.exec('PRAGMA journal_mode=DELETE'); d.close(); if (!look(tmp)) { fs.rmSync(tmp, { force: true }); throw Object.assign(new Error('The backup is not readable.'), { code: 'BACKUP' }); } fs.renameSync(tmp, file); thin(dir); return file;
}
function files(dir) { let l = []; try { l = fs.readdirSync(dir); } catch {} return l.map((n) => { const m = NAME.exec(n); return m && { name: n, file: path.join(dir, n), at: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime(), before: Boolean(m[7]) }; }).filter(Boolean).sort((a, b) => b.at - a.at); }
/** Keep the newest of each of the last 7 days and 4 weeks, and the last 3 made before something risky */
function thin(dir) {
  const all = files(dir), keep = new Set(all.filter((f) => f.before).slice(0, 3)), days = new Set(), weeks = new Set();
  for (const f of all.filter((x) => !x.before)) { const day = stamp(f.at).slice(0, 8), week = Math.floor((f.at / DAY + 3) / 7); if (days.size < 7 && !days.has(day)) { days.add(day); keep.add(f); } if (weeks.size < 4 && !weeks.has(week)) { weeks.add(week); keep.add(f); } } for (const f of all) if (!keep.has(f)) fs.rmSync(f.file, { force: true });
}
const list = (dir) => files(dir).map((f) => ({ name: f.name, at: f.at, before: f.before, ...(look(f.file) || { bad: true }) }));
/** Puts a copy in place of the library. The old file is kept next to it under another name. The library must be closed. */
function swap(file, from, now = Date.now()) {
  if (!look(from)) throw Object.assign(new Error('This backup is damaged.'), { code: 'BACKUP' }); const tmp = file + '.new', old = `${file}.replaced-${stamp(now)}`; fs.copyFileSync(from, tmp); if (fs.existsSync(file)) fs.renameSync(file, old);
  try { for (const x of ['-wal', '-shm']) if (fs.existsSync(file + x)) fs.renameSync(file + x, old + x); fs.renameSync(tmp, file); } catch (e) { if (!fs.existsSync(file) && fs.existsSync(old)) fs.renameSync(old, file); throw e; } return old;
}
/** Opens the library, or says that it is damaged. A damaged file is never changed or deleted. */
function open(file) { let db; try { db = new Db(file); if (!db.check()) throw Object.assign(new Error('damaged'), { code: 'DAMAGED' }); return { db }; } catch (e) { db?.close(); if (e.code === 'NEWER') return { problem: 'newer' }; return { problem: 'damaged' }; } }
module.exports = { make, list, swap, open, look, files };

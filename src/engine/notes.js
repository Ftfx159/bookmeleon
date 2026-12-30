// Highlights with a comment, and reminders. Both are the user's own data, so they live in the library and in its backups.
const { randomUUID } = require('node:crypto'), { TITLE, clean, reindex } = require('./library'), { quiet } = require('./notices');
const MOST = 500, YEAR = 366 * 86400000;
const COLS = 'id, uid, quote, block, start, comment, made_at, changed_at', of = (db, bookmark) => db.all(`SELECT ${COLS} FROM note WHERE bookmark_id=? ORDER BY block, start, id`, bookmark);
const fail = (code) => { throw Object.assign(new Error(code), { code }); };
/** Every line of the quote on its own, without the spaces around it */
const tidy = (q) => clean(q, 5000).split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
function add(db, bookmark, n, now = Date.now()) {
  const quote = tidy(n.quote), old = db.get('SELECT id FROM note WHERE bookmark_id=? AND quote=? AND block=? AND start=?', bookmark, quote, n.block, n.start); if (!quote) fail('INPUT'); if (old) return old.id; if (db.get('SELECT count(*) n FROM note WHERE bookmark_id=?', bookmark).n >= MOST) fail('FULL');
  return db.tx(() => { const id = Number(db.run('INSERT INTO note(uid,bookmark_id,quote,block,start,comment,made_at,changed_at) VALUES (?,?,?,?,?,?,?,?)', n.uid || randomUUID(), bookmark, quote, n.block, n.start, clean(n.comment, 5000) || null, n.made_at ?? now, n.changed_at ?? now).lastInsertRowid); reindex(db, bookmark); return id; });
}
function edit(db, id, comment, now = Date.now()) { const n = db.get('SELECT bookmark_id b, changed_at c FROM note WHERE id=?', id); if (n) db.tx(() => { db.run('UPDATE note SET comment=?, changed_at=? WHERE id=?', clean(comment, 5000) || null, Math.max(now, n.c + 1), id); reindex(db, n.b); }); }
function drop(db, id) { const n = db.get('SELECT bookmark_id b FROM note WHERE id=?', id); if (n) db.tx(() => { db.run('DELETE FROM note WHERE id=?', id); reindex(db, n.b); }); }

/** One reminder for each bookmark; null takes it away */
function remind(db, ids, at, now = Date.now()) {
  if (at !== null && !(Number.isSafeInteger(at) && at > now - 60000 && at < now + 10 * YEAR)) fail('INPUT');
  db.tx(() => { for (const id of ids) if (at === null) db.run('DELETE FROM reminder WHERE bookmark_id=?', id); else db.run('INSERT INTO reminder(bookmark_id,due_at) SELECT id, ? FROM bookmark WHERE id=? ON CONFLICT(bookmark_id) DO UPDATE SET due_at=excluded.due_at, told_at=NULL', at, id); }); return ids.length;
}
/** Says what is due, once. During quiet hours it waits. */
function due(db, set, show, now = Date.now()) {
  const l = db.all(`SELECT r.bookmark_id id, ${TITLE} title FROM reminder r JOIN bookmark b ON b.id=r.bookmark_id WHERE r.due_at<=? AND r.told_at IS NULL AND b.trashed_at IS NULL ORDER BY r.due_at`, now); if (!l.length || quiet(set('notify.quiet'), now)) return 0;
  db.tx(() => { for (const r of l) db.run('UPDATE reminder SET told_at=? WHERE bookmark_id=?', now, r.id); }); if (l.length > 3) show({ kind: 'reminds', n: l.length }); else for (const r of l) show({ kind: 'remind', id: r.id, title: r.title }); return l.length;
}
module.exports = { of, add, edit, drop, remind, due, tidy };

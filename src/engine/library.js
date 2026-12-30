// Everything the user can do to their own library. The user's words always win over the browser's.
const { randomUUID } = require('node:crypto'), pages = require('./pages'), { link, looseKey } = require('./link');
const DAY = 86400000;
const TITLE = `COALESCE(NULLIF(b.title_user,''), NULLIF(b.title_browser,''), NULLIF(b.title_page,''), b.host, b.url)`;
const DESC = `COALESCE(NULLIF(b.desc_user,''), NULLIF(b.desc_browser,''), NULLIF(b.desc_page,''), '')`;
const clean = (s, max = 4000) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

/** Puts one bookmark's current words into the search index */
function reindex(db, id) {
  db.run('DELETE FROM fts_words WHERE rowid=?', id); db.run('DELETE FROM fts_parts WHERE rowid=?', id);
  const b = db.get(`SELECT ${TITLE} AS title, ${DESC} AS descr, b.host, b.url, b.notes FROM bookmark b WHERE b.id=?`, id); if (!b) return;
  const tags = db.all('SELECT t.name FROM bookmark_tag x JOIN tag t ON t.id=x.tag_id WHERE x.bookmark_id=?', id).map((t) => t.name).join(' ');
  const folders = [...new Set(db.all('SELECT DISTINCT folder_path f FROM placement WHERE bookmark_id=?', id).flatMap((p) => JSON.parse(p.f)))].join(' ');
  const marks = db.all('SELECT quote, comment FROM note WHERE bookmark_id=?', id).flatMap((n) => [n.quote, n.comment]), url = b.url.slice(0, 2000), notes = [b.notes, ...marks].filter(Boolean).join('\n');
  db.run('INSERT INTO fts_words(rowid,title,host,url,descr,notes,tags,folders) VALUES (?,?,?,?,?,?,?,?)', id, b.title, b.host || '', url, b.descr, notes, tags, folders);
  db.run('INSERT INTO fts_parts(rowid,title,url,descr,notes,tags,folders) VALUES (?,?,?,?,?,?,?)', id, b.title, url, b.descr, notes, tags, folders);
}
function insert(db, l, f = {}) {
  return Number(db.run('INSERT INTO bookmark(uid,url,url_key,host,title_browser,title_user,desc_browser,desc_user,notes,added_at,modified_at,modified_from) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    randomUUID(), l.url, l.key, l.host, f.title_browser ?? null, f.title_user ?? null, f.desc_browser ?? null, f.desc_user ?? null, f.notes ?? null, f.added_at ?? null, f.modified_at ?? null, f.modified_from ?? null).lastInsertRowid);
}
function tagId(db, name) {
  name = clean(name, 100); if (!name) return null;
  return db.get('SELECT id FROM tag WHERE name=?', name)?.id ?? Number(db.run('INSERT INTO tag(name) VALUES (?)', name).lastInsertRowid);
}
function addTags(db, id, names) { for (const n of names) { const t = tagId(db, n); if (t) db.run('INSERT OR IGNORE INTO bookmark_tag VALUES (?,?)', id, t); } }
function dropTags(db, id, names) {
  for (const n of names) db.run('DELETE FROM bookmark_tag WHERE bookmark_id=? AND tag_id=(SELECT id FROM tag WHERE name=?)', id, clean(n, 100));
  db.run('DELETE FROM tag WHERE id NOT IN (SELECT tag_id FROM bookmark_tag)');
}

/** Add a link by hand. An existing one is returned, and taken out of Trash if it was there. */
function add(db, /** @type {any} */ { url, title, description, notes, tags = [] }, now = Date.now()) {
  const l = link(url); if (!l) throw Object.assign(new Error('This is not a link.'), { code: 'BAD_LINK' });
  return db.tx(() => {
    const old = db.get('SELECT id, trashed_at FROM bookmark WHERE url_key=?', l.key);
    if (old) { if (old.trashed_at) db.run('UPDATE bookmark SET trashed_at=NULL WHERE id=?', old.id); return { id: old.id, existed: true }; }
    const id = insert(db, l, { title_user: clean(title, 1000) || null, desc_user: clean(description) || null, notes: clean(notes, 20000) || null, added_at: now });
    addTags(db, id, tags); reindex(db, id); return { id, existed: false };
  });
}
function edit(db, id, f, now = Date.now()) {
  db.tx(() => {
    const set = (col, v) => db.run(`UPDATE bookmark SET ${col}=?, modified_at=?, modified_from='user' WHERE id=?`, v, now, id);
    if ('title' in f) set('title_user', clean(f.title, 1000) || null);
    if ('description' in f) set('desc_user', clean(f.description) || null);
    if ('notes' in f) set('notes', clean(f.notes, 20000) || null);
    if ('favourite' in f) db.run('UPDATE bookmark SET favourite=? WHERE id=?', f.favourite ? 1 : 0, id);
    if ('tags' in f) {
      const want = f.tags.map((t) => clean(t, 100)).filter(Boolean), have = db.all('SELECT t.name FROM bookmark_tag x JOIN tag t ON t.id=x.tag_id WHERE x.bookmark_id=?', id).map((t) => t.name);
      dropTags(db, id, have.filter((h) => !want.some((w) => w.toLowerCase() === h.toLowerCase()))); addTags(db, id, want);
    }
    reindex(db, id);
  });
}
const many = (db, ids, fn) => db.tx(() => { for (const id of ids) fn(id); });
const trash = (db, ids, now = Date.now()) => many(db, ids, (id) => db.run('UPDATE bookmark SET trashed_at=? WHERE id=? AND trashed_at IS NULL', now, id));
const restore = (db, ids) => many(db, ids, (id) => db.run('UPDATE bookmark SET trashed_at=NULL WHERE id=?', id));
/** Remove for good, and remember not to bring it back from a browser that still has it */
function purge(db, ids, now = Date.now()) {
  many(db, ids, (id) => {
    db.run(`INSERT OR REPLACE INTO ignored SELECT source_id, native_id, url_key, 'deleted', ? FROM placement WHERE bookmark_id=?`, now, id);
    pages.drop(db, db.get('SELECT uid FROM bookmark WHERE id=?', id)?.uid ?? ''); db.run('DELETE FROM fts_words WHERE rowid=?', id); db.run('DELETE FROM fts_parts WHERE rowid=?', id); db.run('DELETE FROM bookmark WHERE id=?', id);
  });
}
const emptyOldTrash = (db, now = Date.now(), days = 30) => purge(db, db.all('SELECT id FROM bookmark WHERE trashed_at IS NOT NULL AND trashed_at < ?', now - days * DAY).map((r) => r.id), now);

function details(db, id) {
  const b = db.get(`SELECT b.*, ${TITLE} AS title, ${DESC} AS description FROM bookmark b WHERE b.id=?`, id); if (!b) return null;
  return { ...b, tags: db.all('SELECT t.name FROM bookmark_tag x JOIN tag t ON t.id=x.tag_id WHERE x.bookmark_id=? ORDER BY t.name', id).map((t) => t.name),
    places: db.all('SELECT s.browser_key, s.browser_name, s.profile_name, p.folder_path, p.added_at, p.removed_at FROM placement p JOIN source s ON s.id=p.source_id WHERE p.bookmark_id=? ORDER BY s.browser_name', id).map((p) => ({ ...p, folder: JSON.parse(p.folder_path) })) };
}
/** Links that differ only in http/https, www, a final slash or tracking tags */
function duplicates(db) {
  const groups = new Map();
  for (const b of db.all('SELECT id, url FROM bookmark WHERE trashed_at IS NULL AND host IS NOT NULL')) { const k = looseKey(b.url); if (k) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b.id); } }
  return [...groups.values()].filter((g) => g.length > 1);
}
/** Keep one bookmark and carry over the others' tags, notes and star. The others go to Trash. */
function merge(db, keep, others, now = Date.now()) {
  db.tx(() => {
    const k = db.get('SELECT notes FROM bookmark WHERE id=?', keep), notes = [k.notes];
    for (const id of others) {
      if (id === keep) continue;
      const o = db.get('SELECT notes, favourite FROM bookmark WHERE id=?', id); if (!o) continue;
      notes.push(o.notes); if (o.favourite) db.run('UPDATE bookmark SET favourite=1 WHERE id=?', keep);
      db.run('INSERT OR IGNORE INTO bookmark_tag SELECT ?, tag_id FROM bookmark_tag WHERE bookmark_id=?', keep, id);
      db.run('INSERT OR IGNORE INTO collection_item SELECT collection_id, ?, position FROM collection_item WHERE bookmark_id=?', keep, id);
      db.run('UPDATE note SET bookmark_id=? WHERE bookmark_id=?', keep, id); db.run('INSERT OR IGNORE INTO reminder SELECT ?, due_at, told_at FROM reminder WHERE bookmark_id=?', keep, id); db.run('DELETE FROM reminder WHERE bookmark_id=?', id); trash(db, [id], now);
    }
    db.run('UPDATE bookmark SET notes=? WHERE id=?', [...new Set(notes.filter(Boolean))].join('\n\n') || null, keep); reindex(db, keep);
  });
}
module.exports = { TITLE, DESC, clean, reindex, insert, addTags, dropTags, add, edit, trash, restore, purge, emptyOldTrash, details, duplicates, merge };

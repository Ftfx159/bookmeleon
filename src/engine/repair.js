// Keeps the library healthy: joins duplicates and gives moved bookmarks their new address. Everything here can be taken back.
const lib = require('./library'), { link, looseKey, hash } = require('./link');
const DAY = 86400000, OWN = ['notes', 'favourite', 'title_user', 'desc_user', 'added_at', 'opened_at', 'opens'];
const known = (db, id) => Boolean(db.get('SELECT 1 FROM bookmark WHERE id=?', id)), ids = (db, table, id) => db.all(`SELECT id FROM ${table} WHERE bookmark_id=?`, id).map((r) => r.id);
/** Which one stays depends only on the links, so that two PCs always choose the same: https first, then the shortest */
const order = (a, b) => Number(!/^https:/i.test(a.url)) - Number(!/^https:/i.test(b.url)) || a.url.length - b.url.length || (a.url < b.url ? -1 : 1);
const write = (db, id, now, kind, data) => Number(db.run('INSERT INTO repair(at,kind,bookmark_id,data) VALUES (?,?,?,?)', now, kind, id, JSON.stringify(data)).lastInsertRowid);

/** Keep one bookmark and carry over everything the others have. The others go to Trash. */
function merge(db, keep, others, now = Date.now()) {
  return db.tx(() => {
    const cols = OWN.join(','), was = db.get(`SELECT ${cols} FROM bookmark WHERE id=?`, keep), next = { ...was }, notes = [was.notes], from = [], tags = [], groups = [];
    for (const id of new Set(others)) {
      const o = id === keep ? null : db.get(`SELECT ${cols}, url, trashed_at FROM bookmark WHERE id=?`, id); if (!o) continue;
      notes.push(o.notes); next.favourite ||= o.favourite; next.title_user ||= o.title_user; next.desc_user ||= o.desc_user; next.opens += o.opens; next.opened_at = Math.max(next.opened_at || 0, o.opened_at || 0) || null; if (o.added_at && (!next.added_at || o.added_at < next.added_at)) next.added_at = o.added_at;
      for (const t of db.all('SELECT tag_id t FROM bookmark_tag WHERE bookmark_id=? AND tag_id NOT IN (SELECT tag_id FROM bookmark_tag WHERE bookmark_id=?)', id, keep)) { db.run('INSERT INTO bookmark_tag VALUES (?,?)', keep, t.t); tags.push(t.t); }
      for (const c of db.all('SELECT collection_id c, position p FROM collection_item WHERE bookmark_id=? AND collection_id NOT IN (SELECT collection_id FROM collection_item WHERE bookmark_id=?)', id, keep)) { db.run('INSERT INTO collection_item(collection_id,bookmark_id,position) VALUES (?,?,?)', c.c, keep, c.p); groups.push(c.c); }
      const x = { id, url: o.url, places: ids(db, 'placement', id), notes: ids(db, 'note', id), watch: false, changes: /** @type {number[]} */ ([]), prices: /** @type {number[]} */ ([]), remind: db.get('SELECT due_at, told_at FROM reminder WHERE bookmark_id=?', id) || null };
      db.run('UPDATE placement SET bookmark_id=? WHERE bookmark_id=?', keep, id); db.run('UPDATE note SET bookmark_id=?, changed_at=MAX(changed_at+1,?) WHERE bookmark_id=?', keep, now, id);
      db.run('INSERT OR IGNORE INTO reminder SELECT ?, due_at, told_at FROM reminder WHERE bookmark_id=?', keep, id); db.run('DELETE FROM reminder WHERE bookmark_id=?', id);
      if (db.get('SELECT 1 FROM watch WHERE bookmark_id=?', id) && !db.get('SELECT 1 FROM watch WHERE bookmark_id=?', keep)) { x.watch = true; x.changes = ids(db, 'page_change', id); x.prices = ids(db, 'price_point', id); for (const t of ['watch', 'page_change', 'price_point']) db.run(`UPDATE ${t} SET bookmark_id=? WHERE bookmark_id=?`, keep, id); }
      lib.trash(db, [id], now); from.push(x);
    }
    if (!from.length) return null;
    next.notes = [...new Set(notes.filter(Boolean))].join('\n\n') || null; db.run(`UPDATE bookmark SET ${OWN.map((c) => c + '=?').join(', ')} WHERE id=?`, ...OWN.map((c) => next[c]), keep); lib.reindex(db, keep);
    return write(db, keep, now, 'dup', { was, next, from, tags, groups });
  });
}
/** Links that can only be the same page are joined by themselves. If the better link has a problem, the user decides. */
function auto(db, now = Date.now()) {
  let n = 0; db.tx(() => { for (const g of lib.duplicates(db)) { const l = g.map((id) => db.get('SELECT id, url, link_state s FROM bookmark WHERE id=?', id)).sort(order); if (!['unchecked', 'ok', 'unknown'].includes(l[0].s)) continue; if (merge(db, l[0].id, l.slice(1).map((b) => b.id), now)) n += l.length - 1; } }); return { n, at: now };
}
/** A bookmark that already has this page, although the link is written differently */
function twin(db, url) {
  const l = link(url), k = l && looseKey(url); if (!l?.web || !k || db.get('SELECT 1 FROM apart WHERE k=?', hash(k)) || db.get('SELECT 1 FROM bookmark WHERE url_key=?', l.key)) return null; const host = l.host.replace(/^www\./, '');
  return db.all('SELECT id, url FROM bookmark WHERE host IN (?,?) AND trashed_at IS NULL', host, `www.${host}`).find((b) => looseKey(b.url) === k)?.id ?? null;
}
const nameKey = (host, title) => hash(`title:${host}|${title}`);
/** Same website and same name, but another link. Only a suggestion. */
function alike(db) {
  const sure = new Set(lib.duplicates(db).map((g) => g.join())), out = [];
  for (const r of db.all(`SELECT host, t, group_concat(id) l FROM (SELECT b.id, b.host, ${lib.TITLE} t FROM bookmark b WHERE b.trashed_at IS NULL AND b.host IS NOT NULL ORDER BY b.id) WHERE length(t)>=12 AND t<>host GROUP BY host, t HAVING count(*) BETWEEN 2 AND 4 LIMIT 200`)) if (!sure.has(r.l) && !db.get('SELECT 1 FROM apart WHERE k=?', nameKey(r.host, r.t))) out.push(r.l.split(',').map(Number)); return out;
}
/** "These are not duplicates": never join or suggest them again */
function apart(db, list, now = Date.now()) { void now; db.tx(() => { for (const id of list) { const b = db.get(`SELECT b.url, b.host, ${lib.TITLE} t FROM bookmark b WHERE b.id=?`, id), k = b && looseKey(b.url); if (k) { db.run('INSERT OR IGNORE INTO apart VALUES (?)', hash(k)); db.run('INSERT OR IGNORE INTO apart VALUES (?)', nameKey(b.host, b.t)); } } }); }

/** Gives a bookmark another address. If that address is already saved, the two become one. */
function move(db, id, url, now = Date.now()) {
  const l = link(url), b = db.get('SELECT id, url, url_key, host, link_state, link_why, link_to FROM bookmark WHERE id=?', id); if (!l?.web) throw Object.assign(new Error('This is not a website link.'), { code: 'BAD_LINK' }); if (!b || b.url_key === l.key) return { id, joined: false };
  return db.tx(() => {
    const other = db.get('SELECT id FROM bookmark WHERE url_key=?', l.key); if (other) { lib.restore(db, [other.id]); merge(db, other.id, [id], now); return { id: other.id, joined: true }; }
    place(db, id, l, now); db.run(`UPDATE bookmark SET link_state='unchecked', link_why=NULL, link_to=NULL, link_mute=0 WHERE id=?`, id); write(db, id, now, 'move', { from: b, to: l.url }); return { id, joined: false };
  });
}
function place(db, id, l, now) {
  db.run('UPDATE bookmark SET url=?, url_key=?, host=?, link_fails=0, link_fail_first=NULL, link_next_at=NULL, link_told=NULL WHERE id=?', l.url, l.key, l.host, id); db.run('UPDATE note SET changed_at=MAX(changed_at+1,?) WHERE bookmark_id=?', now, id);
  db.run(`UPDATE watch SET etag=NULL, last_modified=NULL, content_text=NULL, feed_url=NULL, method='page', state='learning', next_check_at=? WHERE bookmark_id=?`, now, id); lib.reindex(db, id);
}
/** Takes one repair back */
function undo(db, rid, now = Date.now()) {
  const r = db.get('SELECT * FROM repair WHERE id=? AND undone_at IS NULL', rid); if (!r) return false; const d = JSON.parse(r.data), keep = r.bookmark_id;
  return db.tx(() => {
    if (r.kind === 'move') { const l = link(d.from.url), taken = db.get('SELECT id FROM bookmark WHERE url_key=?', l.key); if (taken && taken.id !== keep) return false; place(db, keep, l, now); db.run('UPDATE bookmark SET link_state=?, link_why=?, link_to=?, link_mute=1 WHERE id=?', d.from.link_state, d.from.link_why, d.from.link_to, keep); } else {
      const back = d.from.filter((x) => known(db, x.id)); if (!back.length) return false; const give = (t, l, id) => { for (const i of l) db.run(`UPDATE ${t} SET bookmark_id=? WHERE id=? AND bookmark_id=?`, id, i, keep); };
      for (const x of back) {
        lib.restore(db, [x.id]); give('placement', x.places, x.id); for (const n of x.notes) db.run('UPDATE note SET bookmark_id=?, changed_at=MAX(changed_at+1,?) WHERE id=? AND bookmark_id=?', x.id, now, n, keep);
        if (x.watch && !db.get('SELECT 1 FROM watch WHERE bookmark_id=?', x.id)) { db.run('UPDATE watch SET bookmark_id=? WHERE bookmark_id=?', x.id, keep); give('page_change', x.changes, x.id); give('price_point', x.prices, x.id); }
        if (x.remind) { db.run('DELETE FROM reminder WHERE bookmark_id=? AND due_at=?', keep, x.remind.due_at); db.run('INSERT OR IGNORE INTO reminder VALUES (?,?,?)', x.id, x.remind.due_at, x.remind.told_at); } db.run('UPDATE bookmark SET link_mute=1 WHERE id=?', x.id);
      }
      for (const t of d.tags) db.run('DELETE FROM bookmark_tag WHERE bookmark_id=? AND tag_id=?', keep, t); for (const c of d.groups) db.run('DELETE FROM collection_item WHERE bookmark_id=? AND collection_id=?', keep, c);
      for (const c of OWN) db.run(`UPDATE bookmark SET ${c}=? WHERE id=? AND ${c} IS ?`, d.was[c], keep, d.next[c]); // what the user changed since then stays
      apart(db, [keep, ...back.map((x) => x.id)]); for (const x of [keep, ...back.map((y) => y.id)]) lib.reindex(db, x);
    }
    db.run('UPDATE repair SET undone_at=? WHERE id=?', now, rid); return true;
  });
}
const list = (db) => db.all(`SELECT r.id, r.at, r.kind, r.data, b.id bookmark, b.url, b.host, ${lib.TITLE} title FROM repair r JOIN bookmark b ON b.id=r.bookmark_id WHERE r.undone_at IS NULL ORDER BY r.id DESC LIMIT 300`).map(({ data, ...r }) => { const d = JSON.parse(data); return { ...r, old: r.kind === 'move' ? [d.from.url] : d.from.map((x) => x.url) }; });
const forget = (db, now = Date.now(), days = 30) => db.run('DELETE FROM repair WHERE at<?', now - days * DAY);
/** Other links this bookmark had or took over. When it becomes private, they must not stay readable either. */
function shadows(db, id) {
  const keys = new Set(db.all('SELECT url_key k FROM placement WHERE bookmark_id=?', id).map((p) => p.k)), others = [];
  for (const r of db.all('SELECT kind, data FROM repair WHERE bookmark_id=? AND undone_at IS NULL', id)) { const d = JSON.parse(r.data); for (const u of r.kind === 'move' ? [d.from] : d.from) { const l = link(u.url); if (l) keys.add(l.key); if (r.kind === 'dup' && db.get('SELECT 1 FROM bookmark WHERE id=? AND trashed_at IS NOT NULL', u.id)) others.push(u.id); } } return { keys: [...keys], others };
}
module.exports = { merge, auto, twin, alike, apart, move, undo, list, forget, shadows };

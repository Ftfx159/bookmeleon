// Compares what a browser has now with what it had last time. One way only: browser to app.
const { link, hash } = require('./link'), lib = require('./library');
const GUARD_COUNT = 20, GUARD_SHARE = 0.25, sec = (ms) => (ms ? Math.floor(ms / 1000) : 0);
const snap = (db, bid) => db.get('SELECT id,url,url_key,host,title_browser,desc_browser,added_at,modified_at,modified_from,trashed_at FROM bookmark WHERE id=?', bid);

/**
 * partial: the items are only an addition (an import), so nothing counts as removed.
 * handover: first sync through the connector. Folder names may be spelled differently there, which is not a change.
 * force: the user confirmed a large removal.
 */
function sync(db, sourceId, items, { now = Date.now(), trigger = 'auto', partial = false, force = false, handover = false } = {}) {
  return db.tx(() => {
    const source = db.get('SELECT * FROM source WHERE id=?', sourceId); if (!source) throw new Error('Unknown browser.');
    const run = Number(db.run('INSERT INTO sync_run(source_id,started_at,trigger,result) VALUES (?,?,?,?)', sourceId, now, trigger, 'ok').lastInsertRowid);
    const count = { added: 0, changed: 0, removed: 0 }, touched = new Set();
    const note = (kind, bid, before, after) => db.run('INSERT INTO sync_change(run_id,kind,bookmark_id,before_json,after_json) VALUES (?,?,?,?,?)', run, kind, bid, before && JSON.stringify(before), after && JSON.stringify(after));

    // 1. pair what the browser has now with what is known
    const rows = db.all('SELECT * FROM placement WHERE source_id=?', sourceId), byId = new Map(rows.map((p) => [p.native_id, p])), free = new Set(rows), pairs = [], fresh = [], seen = new Set();
    for (const it of items) {
      const l = link(it.url); if (!l || seen.has(it.nativeId)) continue; seen.add(it.nativeId);
      const x = { ...it, l, folderJson: JSON.stringify(it.folder || []), tags: it.tags || [] }, p = byId.get(it.nativeId);
      if (p) { free.delete(p); pairs.push([x, p]); } else fresh.push(x);
    }
    // The browser's own IDs change when a profile moves from file to connector, or is reset. Match those by link, date and folder.
    let left = fresh;
    if (!partial && fresh.length && free.size) for (const [a, b] of [[(p) => `${p.url_key}|${sec(p.added_at)}|${p.folder_path}`, (x) => `${x.l.key}|${sec(x.addedAt)}|${x.folderJson}`], [(p) => `${p.url_key}|${sec(p.added_at)}`, (x) => `${x.l.key}|${sec(x.addedAt)}`], [(p) => `${p.url_key}|${p.folder_path}`, (x) => `${x.l.key}|${x.folderJson}`]]) {
      const map = new Map(); for (const p of [...free].sort((m, n) => (m.removed_at ? 1 : 0) - (n.removed_at ? 1 : 0))) { const k = a(p); if (!map.has(k)) map.set(k, []); map.get(k).push(p); }
      left = left.filter((x) => { const p = map.get(b(x))?.shift(); if (!p) return true; free.delete(p); pairs.push([x, p]); return false; });
    }

    // 2. never believe a sudden large loss without asking
    const live = rows.filter((p) => !p.removed_at).length, gone = partial ? [] : [...free].filter((p) => !p.removed_at);
    if (!force && gone.length > GUARD_COUNT && gone.length > live * GUARD_SHARE) {
      db.run(`UPDATE sync_run SET result='held', removed=?, finished_at=? WHERE id=?`, gone.length, Date.now(), run); db.run(`UPDATE source SET status='held' WHERE id=?`, sourceId);
      return { run, result: 'held', again: source.status === 'held', wouldRemove: gone.length, added: 0, changed: 0, removed: 0 };
    }

    // 3. changed, moved or back again. New browser IDs first get a temporary name, so two can swap safely.
    for (const [x, p] of pairs) if (x.nativeId !== p.native_id) db.run('UPDATE placement SET native_id=? WHERE id=?', `\u0000${p.id}`, p.id);
    for (const [x, p] of pairs) {
      const word = x.title !== (p.title ?? '') || x.l.key !== p.url_key || (x.description != null && x.description !== p.descr), tags = JSON.stringify(x.tags), moved = x.folderJson !== p.folder_path, tagged = tags !== p.tags;
      if (x.nativeId !== p.native_id || word || moved || tagged || p.removed_at || x.position !== p.position || (x.modifiedAt ?? null) !== p.modified_at || (x.addedAt ?? null) !== p.added_at)
        db.run('UPDATE placement SET native_id=?,url_key=?,folder_path=?,position=?,title=?,descr=?,tags=?,added_at=?,modified_at=?,removed_at=NULL WHERE id=?', x.nativeId, x.l.key, x.folderJson, x.position ?? null, x.title, x.description ?? p.descr, tags, x.addedAt ?? null, x.modifiedAt ?? null, p.id);
      if (!word && !(moved && !handover) && !tagged && !p.removed_at) { if (moved) touched.add(p.bookmark_id); continue; }
      const before = { place: p, book: snap(db, p.bookmark_id) }; let bid = p.bookmark_id;
      if (x.l.key !== p.url_key) bid = relink(db, p, x);
      if (word) {
        db.run('UPDATE bookmark SET title_browser=?, desc_browser=COALESCE(?,desc_browser), modified_at=?, modified_from=? WHERE id=?', x.title || null, x.description ?? null, x.modifiedAt ?? now, x.modifiedAt ? 'browser' : 'noticed', bid);
      }
      if (tagged) { const old = JSON.parse(p.tags); lib.dropTags(db, bid, old.filter((t) => !x.tags.includes(t))); lib.addTags(db, bid, x.tags); }
      if (p.removed_at && x.addedAt && before.book.trashed_at && x.addedAt > before.book.trashed_at) db.run('UPDATE bookmark SET trashed_at=NULL WHERE id=?', bid);
      note(p.removed_at && !word && !moved ? 'returned' : 'changed', bid, before, { placeId: p.id, bid }); count.changed++; touched.add(bid); touched.add(p.bookmark_id);
    }

    // 4. new ones, except those the user deleted here or undid
    const secret = !partial && Boolean(db.get('SELECT 1 FROM hidden LIMIT 1')); // links in the private collection never come back by themselves
    for (const x of left) {
      if (secret && db.get('SELECT 1 FROM hidden WHERE hash=?', hash(x.l.key))) continue;
      const ig = db.get('SELECT at, native_id FROM ignored WHERE source_id=? AND (native_id=? OR url_key=?) ORDER BY native_id=? DESC LIMIT 1', sourceId, x.nativeId, x.l.key, x.nativeId);
      if (ig && !partial && (ig.native_id === x.nativeId || !x.addedAt || x.addedAt <= ig.at)) continue;
      const old = db.get('SELECT id, trashed_at, title_browser, desc_browser, added_at FROM bookmark WHERE url_key=?', x.l.key); let bid;
      const before = old ? { book: snap(db, old.id) } : null;
      if (old) {
        bid = old.id;
        db.run('UPDATE bookmark SET title_browser=COALESCE(title_browser,?), desc_browser=COALESCE(desc_browser,?), added_at=CASE WHEN added_at IS NULL OR added_at>? THEN COALESCE(?,added_at) ELSE added_at END WHERE id=?', x.title || null, x.description ?? null, x.addedAt ?? Infinity, x.addedAt ?? null, bid);
        if (old.trashed_at && x.addedAt > old.trashed_at) db.run('UPDATE bookmark SET trashed_at=NULL WHERE id=?', bid); // saved again on purpose
      } else bid = lib.insert(db, x.l, { title_browser: x.title || null, desc_browser: x.description ?? null, notes: x.notes || null, added_at: x.addedAt ?? null, modified_at: x.modifiedAt ?? null, modified_from: x.modifiedAt ? 'browser' : null });
      const pid = Number(db.run('INSERT INTO placement(bookmark_id,source_id,native_id,url_key,folder_path,position,title,descr,tags,added_at,modified_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', bid, sourceId, x.nativeId, x.l.key, x.folderJson, x.position ?? null, x.title, x.description ?? null, JSON.stringify(x.tags), x.addedAt ?? null, x.modifiedAt ?? null).lastInsertRowid);
      lib.addTags(db, bid, x.tags); note('added', bid, before, { placeId: pid, bid, created: !old }); count.added++; touched.add(bid);
    }

    // 5. removed in the browser: kept here and marked, unless the user chose otherwise
    for (const p of gone) {
      const before = { place: p, book: snap(db, p.bookmark_id) }; db.run('UPDATE placement SET removed_at=? WHERE id=?', now, p.id);
      if (source.removal_rule === 'delete' && !db.get('SELECT 1 FROM placement WHERE bookmark_id=? AND removed_at IS NULL', p.bookmark_id)) lib.trash(db, [p.bookmark_id], now);
      note('removed', p.bookmark_id, before, { placeId: p.id, bid: p.bookmark_id }); count.removed++;
    }
    for (const id of touched) lib.reindex(db, id);
    db.run('UPDATE sync_run SET added=?,changed=?,removed=?,finished_at=? WHERE id=?', count.added, count.changed, count.removed, Date.now(), run);
    db.run(`UPDATE source SET status='ready', last_ok_at=?, last_error=NULL WHERE id=?`, now, sourceId);
    if (!count.added && !count.changed && !count.removed && trigger === 'auto') db.run('DELETE FROM sync_run WHERE id=?', run); // nothing happened: no history line
    return { run, result: 'ok', ...count };
  });
}
/** The link itself was edited. Keep the user's notes and tags when no other browser uses the old link. */
function relink(db, p, x) {
  const other = db.get('SELECT id FROM bookmark WHERE url_key=?', x.l.key), shared = db.get('SELECT 1 FROM placement WHERE bookmark_id=? AND id<>?', p.bookmark_id, p.id);
  if (!other && !shared) { db.run(`UPDATE bookmark SET url=?,url_key=?,host=?,link_state='unchecked', link_why=NULL, link_to=NULL, link_mute=0, link_told=NULL, link_fails=0, link_fail_first=NULL, link_checked_at=NULL, link_next_at=NULL WHERE id=?`, x.l.url, x.l.key, x.l.host, p.bookmark_id); db.run('DELETE FROM watch WHERE bookmark_id=?', p.bookmark_id); return p.bookmark_id; }
  const id = other?.id ?? lib.insert(db, x.l, { title_browser: x.title || null, added_at: x.addedAt ?? null });
  db.run('UPDATE placement SET bookmark_id=? WHERE id=?', id, p.id); return id;
}

/** Takes one sync back, in the app only. Later syncs will not repeat what was undone. */
function undo(db, runId, now = Date.now()) {
  return db.tx(() => {
    const run = db.get('SELECT * FROM sync_run WHERE id=?', runId);
    if (!run || run.undone_at || run.result !== 'ok') return { ok: false, reason: 'not-possible' };
    if (db.get(`SELECT 1 FROM sync_change c JOIN sync_run r ON r.id=c.run_id WHERE c.run_id>? AND r.undone_at IS NULL AND c.bookmark_id IN (SELECT bookmark_id FROM sync_change WHERE run_id=?)`, runId, runId)) return { ok: false, reason: 'later-changes' };
    const touched = new Set(), ignore = (p, why) => db.run('INSERT OR REPLACE INTO ignored VALUES (?,?,?,?,?)', p.source_id, p.native_id, p.url_key, why, now);
    for (const c of db.all('SELECT * FROM sync_change WHERE run_id=? ORDER BY id DESC', runId)) {
      const before = c.before_json && JSON.parse(c.before_json), after = JSON.parse(c.after_json), p = db.get('SELECT * FROM placement WHERE id=?', after.placeId);
      const back = (b) => { if (b && db.get('SELECT 1 FROM bookmark WHERE id=?', b.id)) { db.run('UPDATE bookmark SET url=?,url_key=?,host=?,title_browser=?,desc_browser=?,added_at=?,modified_at=?,modified_from=?,trashed_at=? WHERE id=?', b.url, b.url_key, b.host, b.title_browser, b.desc_browser, b.added_at, b.modified_at, b.modified_from, b.trashed_at, b.id); touched.add(b.id); } };
      if (c.kind === 'added') {
        if (p) { if (run.trigger !== 'import') ignore(p, 'undone'); db.run('DELETE FROM placement WHERE id=?', p.id); lib.dropTags(db, after.bid, JSON.parse(p.tags)); }
        const mine = db.get('SELECT 1 FROM bookmark b WHERE b.id=? AND (b.favourite=1 OR b.title_user IS NOT NULL OR b.desc_user IS NOT NULL OR EXISTS (SELECT 1 FROM note WHERE bookmark_id=b.id) OR EXISTS (SELECT 1 FROM reminder WHERE bookmark_id=b.id) OR EXISTS (SELECT 1 FROM placement WHERE bookmark_id=b.id) OR EXISTS (SELECT 1 FROM bookmark_tag WHERE bookmark_id=b.id) OR EXISTS (SELECT 1 FROM collection_item WHERE bookmark_id=b.id))', after.bid);
        if (after.created && !mine) lib.purge(db, [after.bid], now); else if (before) back(before.book); else touched.add(after.bid);
      } else if (c.kind === 'changed') { // the browser's new values stay in "placement", so the next sync sees no difference
        if (p) db.run('UPDATE placement SET bookmark_id=? WHERE id=?', before.book.id, p.id);
        if (after.bid !== before.book.id && !db.get('SELECT 1 FROM placement WHERE bookmark_id=?', after.bid)) lib.purge(db, [after.bid], now);
        back(before.book);
      } else { // removed or returned: keep the bookmark as the user's own, no longer tied to this browser
        if (p) { ignore(p, 'undone'); db.run('DELETE FROM placement WHERE id=?', p.id); }
        back(before.book);
      }
    }
    for (const id of touched) lib.reindex(db, id);
    db.run('UPDATE sync_run SET undone_at=? WHERE id=?', now, runId); return { ok: true };
  });
}
const forgetOld = (db, now = Date.now(), days = 90) => db.run('DELETE FROM sync_run WHERE started_at < ?', now - days * 86400000);
module.exports = { sync, undo, forgetOld };

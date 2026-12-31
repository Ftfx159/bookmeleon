// Finds connections between bookmarks. Plain counting on this PC: no AI service, nothing leaves the computer.
const { read } = require('./pages'), { row } = require('./search'), lib = require('./library');
const DAY = 86400000, FORGOTTEN = 'b.trashed_at IS NULL AND b.host IS NOT NULL AND b.added_at < ? AND COALESCE(b.opened_at,0) < ?';
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u, flat = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase();
/** The words of a text as the search index knows them: whole words, or groups of three signs */
function* pieces(text) { for (const run of flat(text).match(/[\p{L}\p{N}]+/gu) || []) { if (CJK.test(run)) { const c = [...run]; for (let i = 0; i + 3 <= c.length; i++) yield ['parts', c.slice(i, i + 3).join('')]; } else if (run.length >= 3 && !/^\d+$/.test(run)) yield ['words', run]; } }
function vocabulary(db) { if (!db.vocab) { db.raw.exec('CREATE VIRTUAL TABLE IF NOT EXISTS temp.v_words USING fts5vocab(main, fts_words, row); CREATE VIRTUAL TABLE IF NOT EXISTS temp.v_parts USING fts5vocab(main, fts_parts, row)'); db.vocab = true; } }
/** Rare words that two bookmarks share say more than common ones */
function scores(db, id) {
  vocabulary(db); const b = db.get(`SELECT b.uid, b.host, b.notes, ${lib.TITLE} title, ${lib.DESC} descr FROM bookmark b WHERE b.id=?`, id); if (!b) return new Map();
  const all = Math.max(1, db.get('SELECT count(*) n FROM bookmark').n), most = Math.max(4, all * 0.05), tf = new Map(), add = (text, w) => { for (const [k, t] of pieces(text || '')) tf.set(`${k}:${t}`, (tf.get(`${k}:${t}`) || 0) + w); }, tags = db.all('SELECT tag_id t FROM bookmark_tag WHERE bookmark_id=?', id).map((r) => r.t);
  add(b.title, 3); add(b.descr, 1.5); add(b.notes, 1); add((read(db, b.uid)?.blocks || []).slice(0, 40).map((x) => x.t).join(' ').slice(0, 4000), 0.4);
  const best = [...tf].sort((x, y) => y[1] - x[1]).slice(0, 80).map(([k, w]) => { const kind = k.slice(0, 5), t = k.slice(6), df = db.get(`SELECT doc FROM temp.v_${kind} WHERE term=?`, t)?.doc || 0; return { kind, t, df, idf: Math.log(all / (df || 1)) + 0.5, w }; }).filter((x) => x.df > 1 && x.df <= most).sort((x, y) => Math.min(y.w, 4) * y.idf - Math.min(x.w, 4) * x.idf).slice(0, 14);
  const found = new Map(), at = (i) => { let f = found.get(i); if (!f) found.set(i, f = { score: 0, words: [], tags: 0 }); return f; };
  for (const x of best) for (const r of db.all(`SELECT rowid i FROM fts_${x.kind} WHERE fts_${x.kind} MATCH ? LIMIT 500`, `"${x.t}"`)) { const f = at(r.i); f.score += x.idf; f.words.push(x.t); }
  for (const t of tags) { const l = db.all('SELECT bookmark_id i FROM bookmark_tag WHERE tag_id=? LIMIT 2000', t); if (l.length <= Math.max(20, all * 0.2)) for (const r of l) { const f = at(r.i); f.score += 1.5; f.tags++; } }
  found.delete(id); for (const [i, f] of found) if (f.words.length + f.tags < 2) found.delete(i); return found;
}
function related(db, id, limit = 5) { return [...scores(db, id)].sort((a, b) => b[1].score - a[1].score || b[0] - a[0]).slice(0, limit * 4).map(([i, f]) => { const r = row(db, i); return r && !r.trashed_at ? { ...r, why: f.words.slice(0, 2) } : null; }).filter(Boolean).slice(0, limit); }
/** Tags that similar bookmarks and the same website already have */
function ideas(db, id, limit = 4) {
  const n = new Map(), host = db.get('SELECT host FROM bookmark WHERE id=?', id)?.host, give = (i, w) => { for (const t of db.all('SELECT t.name FROM bookmark_tag x JOIN tag t ON t.id=x.tag_id WHERE x.bookmark_id=?', i)) n.set(t.name, (n.get(t.name) || 0) + w); };
  for (const [i, f] of [...scores(db, id)].sort((a, b) => b[1].score - a[1].score).slice(0, 12)) give(i, 1 + f.words.length * 0.3); if (host) for (const r of db.all('SELECT id FROM bookmark WHERE host=? AND id<>? AND trashed_at IS NULL LIMIT 50', host, id)) give(r.id, 0.8);
  for (const t of db.all('SELECT t.name FROM bookmark_tag x JOIN tag t ON t.id=x.tag_id WHERE x.bookmark_id=?', id)) n.delete(t.name); return [...n].filter((x) => x[1] >= 1.5).sort((a, b) => b[1] - a[1]).slice(0, limit).map((x) => x[0]);
}
/** Ready-made suggestions for bookmarks without tags: from their folders, their website and similar bookmarks */
function organise(db) {
  const groups = new Map(), done = new Set(), put = (tag, why, i) => { tag = lib.clean(tag, 100); if (tag.length < 2) return; const k = tag.toLowerCase(); let g = groups.get(k); if (!g) groups.set(k, g = { tag, why, ids: new Set() }); g.ids.add(i); }, free = db.all('SELECT b.id, b.host FROM bookmark b WHERE b.trashed_at IS NULL AND NOT EXISTS (SELECT 1 FROM bookmark_tag x WHERE x.bookmark_id=b.id) ORDER BY b.id DESC LIMIT 20000');
  const folders = new Map(); for (const p of db.all('SELECT bookmark_id i, folder_path f FROM placement WHERE removed_at IS NULL')) if (!folders.has(p.i)) folders.set(p.i, JSON.parse(p.f)); for (const b of free) { const f = folders.get(b.id); if (f?.length > 1) put(f.at(-1), 'folder', b.id); }
  for (const [k, g] of groups) if (g.ids.size < 2) groups.delete(k); else for (const i of g.ids) done.add(i);
  const sites = new Map(); for (const r of db.all('SELECT b.host h, t.name t, count(*) n, (SELECT count(*) FROM bookmark y WHERE y.host=b.host AND EXISTS (SELECT 1 FROM bookmark_tag z WHERE z.bookmark_id=y.id)) m FROM bookmark b JOIN bookmark_tag x ON x.bookmark_id=b.id JOIN tag t ON t.id=x.tag_id WHERE b.host IS NOT NULL GROUP BY b.host, t.id HAVING n>=2')) if (r.n >= r.m * 0.6 && (sites.get(r.h)?.n || 0) < r.n) sites.set(r.h, r);
  for (const b of free) if (!done.has(b.id) && sites.has(b.host)) { put(sites.get(b.host).t, 'site', b.id); done.add(b.id); }
  if (db.get('SELECT 1 FROM tag LIMIT 1')) for (const b of free.filter((x) => !done.has(x.id)).slice(0, 150)) { const t = ideas(db, b.id, 1)[0]; if (t) put(t, 'similar', b.id); }
  return [...groups.values()].sort((a, b) => b.ids.size - a.ids.size).slice(0, 30).map((g) => ({ tag: g.tag, why: g.why, ids: [...g.ids], titles: [...g.ids].slice(0, 3).map((i) => row(db, i).title) }));
}
/** The start page */
function home(db, now = Date.now()) {
  const n = (sql, ...a) => Number(Object.values(db.get(sql, ...a))[0]), old = [now - 180 * DAY, now - 180 * DAY], rows = (sql, ...a) => db.all(sql, ...a).map((r) => row(db, r.id)), first = new Date(now); first.setDate(1); first.setHours(0, 0, 0, 0); first.setMonth(first.getMonth() - 11);
  const at = (i) => new Date(first.getFullYear(), first.getMonth() + i, 1).getTime(), starts = Array.from({ length: 12 }, (_, i) => at(i));
  // everything is counted in one pass over the table
  const c = db.get(`SELECT count(*) AS total, sum(${FORGOTTEN}) AS forgotten, sum(b.added_at>=?) AS today, ${starts.map((_, i) => `sum(b.added_at>=? AND b.added_at<?) AS m${i}`).join(', ')} FROM bookmark b WHERE b.trashed_at IS NULL`, ...old, new Date(now).setHours(0, 0, 0, 0), ...starts.flatMap((x, i) => [x, starts[i + 1] ?? Number.MAX_SAFE_INTEGER])), months = starts.map((x, i) => ({ at: x, n: c[`m${i}`] || 0 }));
  const links = db.get(`SELECT count(link_checked_at) checked, sum(link_state='moved') moved, sum(link_state IN ('problem','dead')) broken, max(link_checked_at) last FROM bookmark b WHERE b.trashed_at IS NULL AND b.host IS NOT NULL AND b.link_mute=0`);
  return { links, total: c.total, saved: n('SELECT count(*) FROM pages.page'), watched: n('SELECT count(*) FROM watch'), forgotten: c.forgotten || 0, today: c.today || 0, months,
    recent: rows('SELECT id FROM bookmark WHERE trashed_at IS NULL ORDER BY added_at DESC NULLS LAST, id DESC LIMIT 5'), again: rows(`SELECT b.id FROM bookmark b WHERE ${FORGOTTEN} ORDER BY (b.id*7919 + ?*104729) % 1000003 LIMIT 4`, ...old, Math.floor(now / DAY)), sites: db.all('SELECT s.host, s.n, EXISTS (SELECT 1 FROM pages.icon i WHERE i.host=s.host AND i.data IS NOT NULL) icon FROM (SELECT host, count(*) n FROM bookmark WHERE trashed_at IS NULL AND host IS NOT NULL GROUP BY host ORDER BY n DESC, host LIMIT 5) s') };
}
const health = (db) => { const n = (sql) => Number(Object.values(db.get(sql))[0]); return { duplicates: lib.duplicates(db).reduce((a, g) => a + g.length - 1, 0), problems: n(`SELECT count(*) FROM bookmark b WHERE ${lib.PROBLEM} AND b.trashed_at IS NULL`), untagged: n('SELECT count(*) FROM bookmark b WHERE b.trashed_at IS NULL AND NOT EXISTS (SELECT 1 FROM bookmark_tag x WHERE x.bookmark_id=b.id)') }; };
module.exports = { related, ideas, organise, home, health };

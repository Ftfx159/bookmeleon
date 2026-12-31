// Turns what a person types into a safe search. Their text only ever travels as a bound value.
const { TITLE, DESC, PROBLEM } = require('./library'), { spaced } = require('./pages'), DAY = 86400000;
const REMOVED = 'EXISTS (SELECT 1 FROM placement p WHERE p.bookmark_id=b.id) AND NOT EXISTS (SELECT 1 FROM placement p WHERE p.bookmark_id=b.id AND p.removed_at IS NULL)';
const like = (s) => `%${s.replace(/[\\%_]/g, '\\$&')}%`, fts = (s) => `"${s.replace(/"/g, '""')}"`;

function parse(text) {
  const terms = [], filters = []; const re = /(-?)(?:([a-z]+):)?(?:"([^"]*)"?|(\S+))/gi; let m;
  const src = String(text ?? '').normalize('NFC').replace(/[\u0000-\u001f]/g, ' ').slice(0, 500);
  while ((m = re.exec(src)) && terms.length + filters.length < 20) {
    const not = m[1] === '-', key = m[2]?.toLowerCase(), value = m[3] ?? m[4];
    if (key && ['site', 'tag', 'folder', 'browser', 'added', 'is'].includes(key) && value) filters.push({ key, value, not });
    else { const v = (m[2] ? `${m[2]}:` : '') + value; if (v.trim()) terms.push({ value: v.trim(), exact: m[3] !== undefined, not }); }
  }
  return { terms, filters };
}
function date(v) { const m = /^([<>]?)=?(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(v); if (!m) return null; const a = new Date(+m[2], +(m[3] || 1) - 1, +(m[4] || 1)).getTime(), b = m[4] ? new Date(+m[2], +m[3] - 1, +m[4] + 1) : m[3] ? new Date(+m[2], +m[3], 1) : new Date(+m[2] + 1, 0, 1); return { op: m[1], from: a, to: b.getTime() }; }
function condition(f) {
  const v = f.value;
  switch (f.key) {
    case 'site': return ["(b.host=? OR b.host LIKE ? ESCAPE '\\')", v.toLowerCase(), '%.' + v.toLowerCase().replace(/[\\%_]/g, '\\$&')];
    case 'tag': return ['EXISTS (SELECT 1 FROM bookmark_tag x JOIN tag t ON t.id=x.tag_id WHERE x.bookmark_id=b.id AND t.name=?)', v];
    case 'folder': return ["EXISTS (SELECT 1 FROM placement p WHERE p.bookmark_id=b.id AND p.folder_path LIKE ? ESCAPE '\\')", like(JSON.stringify(v).slice(1, -1))];
    case 'browser': return ["EXISTS (SELECT 1 FROM placement p JOIN source s ON s.id=p.source_id WHERE p.bookmark_id=b.id AND (s.browser_key=? OR s.browser_name LIKE ? ESCAPE '\\'))", v.toLowerCase(), like(v)];
    case 'added': { const d = date(v); if (!d) return ['0']; return d.op === '>' ? ['b.added_at>=?', d.from] : d.op === '<' ? ['b.added_at<?', d.from] : ['b.added_at>=? AND b.added_at<?', d.from, d.to]; }
    default: return [({ watched: 'EXISTS (SELECT 1 FROM watch w WHERE w.bookmark_id=b.id)', changed: 'EXISTS (SELECT 1 FROM page_change c WHERE c.bookmark_id=b.id AND c.seen_at IS NULL)', dead: "b.link_state='dead'", problem: PROBLEM, moved: "b.link_state='moved'", broken: "b.link_state IN ('problem','dead')", removed: REMOVED, favourite: 'b.favourite=1', noted: 'b.notes IS NOT NULL', highlighted: 'EXISTS (SELECT 1 FROM note n WHERE n.bookmark_id=b.id)', reminder: 'EXISTS (SELECT 1 FROM reminder r WHERE r.bookmark_id=b.id)', saved: 'EXISTS (SELECT 1 FROM pages.page p WHERE p.uid=b.uid)', forgotten: `b.host IS NOT NULL AND b.added_at < ${Date.now() - 180 * DAY} AND COALESCE(b.opened_at,0) < ${Date.now() - 180 * DAY}`, untagged: 'NOT EXISTS (SELECT 1 FROM bookmark_tag x WHERE x.bookmark_id=b.id)' })[v.toLowerCase()] || '0'];
  }
}
/** One bookmark as the lists show it */
const row = (db, id) => db.get(`SELECT b.id, b.uid, b.url, b.host, ${TITLE} AS title, ${DESC} AS description, b.added_at, b.modified_at, b.modified_from, b.favourite, b.link_state, b.link_why, b.link_to, (${PROBLEM}) AS problem, b.trashed_at, EXISTS (SELECT 1 FROM pages.icon i WHERE i.host=b.host AND i.data IS NOT NULL) AS icon, EXISTS (SELECT 1 FROM pages.page p WHERE p.uid=b.uid) AS saved FROM bookmark b WHERE b.id=?`, id);
/** @param {{ all?: boolean, favourite?: boolean, tag?: string, source?: number, limit?: number, offset?: number, sort?: string, trash?: boolean, collection?: number, count?: boolean }} [o] */
function search(db, text, o = {}) {
  const { terms, filters } = parse(text), where = [o.trash ? 'b.trashed_at IS NOT NULL' : 'b.trashed_at IS NULL'], args = [];
  const and = (not, sql, ...a) => { where.push(not ? `NOT (${sql})` : `(${sql})`); args.push(...a); };
  const copies = terms.length > 0 && Boolean(db.get('SELECT 1 FROM pages.page LIMIT 1'));
  for (const t of terms) {
    const letters = /[\p{L}\p{N}]/u.test(t.value), any = [], a = [];
    const hits = [];
    if (letters) { hits.push('SELECT rowid FROM fts_words WHERE fts_words MATCH ?'); a.push(fts(t.value) + (t.exact ? '' : '*')); if (copies) { hits.push('SELECT x.id FROM pages.fts_copy f JOIN pages.page p ON p.id=f.rowid JOIN bookmark x ON x.uid=p.uid WHERE f.fts_copy MATCH ?'); a.push(fts(spaced(t.value)) + (t.exact ? '' : '*')); } }
    if ([...t.value].length >= 3) { hits.push('SELECT rowid FROM fts_parts WHERE fts_parts MATCH ?'); a.push(fts(t.value)); }
    else if (!letters || /[^\u0000-\u024f]/.test(t.value)) { any.push(`${TITLE} LIKE ? ESCAPE '\\' OR b.url LIKE ? ESCAPE '\\' OR ${DESC} LIKE ? ESCAPE '\\' OR b.notes LIKE ? ESCAPE '\\'`); a.push(...Array(4).fill(like(t.value))); }
    if (hits.length) any.unshift(`b.id IN (${hits.join(' UNION ')})`);
    and(t.not, any.join(' OR '), ...a);
  }
  for (const f of filters) { const [sql, ...a] = condition(f); and(f.not, sql, ...a); }
  if (o.favourite) and(false, 'b.favourite=1'); if (o.tag) and(false, ...condition({ key: 'tag', value: o.tag })); if (o.source) and(false, 'EXISTS (SELECT 1 FROM placement p WHERE p.bookmark_id=b.id AND p.source_id=?)', o.source);
  if (o.collection) and(false, 'b.id IN (SELECT bookmark_id FROM collection_item WHERE collection_id=?)', o.collection);
  if (o.all) return { ids: db.raw.prepare(`SELECT b.id FROM bookmark b WHERE ${where.join(' AND ')} ORDER BY b.id`).all(...args).map((r) => r.id) };
  const from = `FROM bookmark b WHERE ${where.join(' AND ')}`, first = terms.filter((t) => !t.not).map((t) => t.value).join(' ');
  const order = o.sort === 'title' ? 'title COLLATE NOCASE' : o.sort === 'oldest' ? 'b.added_at IS NULL, b.added_at' : 'b.added_at DESC NULLS LAST', rank = first && !o.sort;
  // First only the numbers of the best rows, then the words of just those rows. Much faster for very broad searches.
  const ranking = rank ? `CASE WHEN ${TITLE} LIKE ? ESCAPE '\\' THEN CASE WHEN ${TITLE} = ? COLLATE NOCASE THEN 0 WHEN ${TITLE} LIKE ? ESCAPE '\\' THEN 1 ELSE 3 END WHEN instr(b.host, ?) THEN 2 ELSE 4 END,` : '';
  const ids = db.raw.prepare(`SELECT b.id${o.count === false ? '' : ', count(*) OVER () AS n'} ${from} ORDER BY ${ranking} ${order.replace(/^title /, TITLE + ' ')}, b.id DESC LIMIT ? OFFSET ?`)
    .all(...args, ...(rank ? [like(first), first, like(first).slice(1), first.toLowerCase()] : []), Math.min(o.limit ?? 200, 1000), o.offset ?? 0);
  const items = ids.map((r) => row(db, r.id));
  return { items, total: o.count === false ? null : ids[0]?.n ?? db.raw.prepare(`SELECT count(*) n ${from}`).get(...args).n };
}
search.words = (text) => parse(text).terms.filter((t) => !t.not).map((t) => t.value);
module.exports = { search, row, parse, REMOVED };

// Import and export: HTML bookmark files, CSV and JSON.
const { fromSeconds, ok } = require('./time'), { link } = require('./link'), { TITLE, DESC } = require('./library'), { sync } = require('./sync');
const MAX = 64 * 1048576, esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const textOf = (n) => { let s = ''; const todo = [n]; while (todo.length) { const x = todo.pop(); if (x.nodeName === '#text') s += x.value; if (x.childNodes) for (let i = x.childNodes.length - 1; i >= 0; i--) todo.push(x.childNodes[i]); } return s.trim(); };

function fromHtml(text) {
  const doc = /** @type {any} */ (require('parse5').parse(text)), items = [], todo = [{ list: doc.childNodes, i: 0, folder: [] }]; let name = null, last = null;
  while (todo.length) { // walks the page in reading order
    const at = todo.at(-1); if (at.i >= at.list.length) { todo.pop(); continue; }
    const n = at.list[at.i++], a = Object.fromEntries((n.attrs || []).map((x) => [x.name, x.value])); let folder = at.folder;
    if (n.nodeName === 'h3') { name = textOf(n); last = null; continue; }
    if (n.nodeName === 'a' && a.href) { last = { url: a.href, title: textOf(n), folder, addedAt: fromSeconds(a.add_date), modifiedAt: fromSeconds(a.last_modified), description: null, tags: (a.tags || '').split(',').map((t) => t.trim()).filter(Boolean) }; items.push(last); continue; }
    if (n.nodeName === 'dd' && last) { last.description = textOf({ childNodes: (n.childNodes || []).filter((c) => c.nodeName === '#text') }) || null; last = null; }
    if (n.nodeName === 'dl' && name !== null) { if (folder.length < 100) folder = [...folder, name]; name = null; }
    if (n.childNodes?.length) todo.push({ list: n.childNodes, i: 0, folder });
  }
  return items;
}
function csvRows(text) {
  const rows = []; let row = [], cell = '', quoted = false; text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0], sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; } else if (c === '"' && !cell) quoted = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some(Boolean));
}
const COLS = { url: ['url', 'link', 'address', 'href'], title: ['name', 'title', 'website name'], description: ['description', 'excerpt'], tags: ['tags', 'labels'], folder: ['folder', 'path'], addedAt: ['date added', 'added', 'created'], modifiedAt: ['date modified', 'modified'], notes: ['notes', 'note'] };
function fromCsv(text) {
  const rows = csvRows(text), head = (rows.shift() || []).map((h) => h.trim().toLowerCase()), at = Object.fromEntries(Object.entries(COLS).map(([k, v]) => [k, head.findIndex((h) => v.includes(h))]));
  if (at.url < 0) throw Object.assign(new Error('The file has no column with links.'), { code: 'NO_LINKS' });
  const get = (r, k) => (at[k] < 0 ? '' : (r[at[k]] ?? '').replace(/^'(?=[=+\-@\t\r])/, '')), when = (v) => (v ? ok(Date.parse(v)) : null);
  return rows.map((r) => ({ url: get(r, 'url'), title: get(r, 'title'), description: get(r, 'description') || null, notes: get(r, 'notes') || null, tags: get(r, 'tags').split(',').map((t) => t.trim()).filter(Boolean), folder: get(r, 'folder').split(' / ').filter(Boolean), addedAt: when(get(r, 'addedAt')), modifiedAt: when(get(r, 'modifiedAt')) }));
}
function fromJson(text) {
  const d = JSON.parse(text), list = Array.isArray(d) ? d : d?.bookmarks; if (!Array.isArray(list)) throw Object.assign(new Error('This is not a bookmark export.'), { code: 'NO_LINKS' });
  const str = (v) => (typeof v === 'string' ? v : ''), arr = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  return list.filter((b) => b && typeof b === 'object').map((b) => ({ url: str(b.url), title: str(b.name ?? b.title), description: str(b.description) || null, notes: str(b.notes) || null, tags: arr(b.tags), folder: arr(b.folder), addedAt: ok(typeof b.added === 'number' ? b.added : Date.parse(str(b.added))), modifiedAt: ok(typeof b.modified === 'number' ? b.modified : Date.parse(str(b.modified))) }));
}
function parse(name, text) {
  if (text.length > MAX) throw new Error('The file is too large.');
  if (/\.json$/i.test(name)) return fromJson(text); if (/\.csv$/i.test(name)) return fromCsv(text); return fromHtml(text);
}
function preview(db, items) {
  const r = { fresh: 0, existing: 0, invalid: 0 }, seen = new Set();
  for (const i of items) { const l = link(i.url); if (!l) r.invalid++; else if (seen.has(l.key) || db.get('SELECT 1 FROM bookmark WHERE url_key=?', l.key)) r.existing++; else { r.fresh++; seen.add(l.key); } }
  return r;
}
function bring(db, items, now = Date.now()) {
  db.run(`INSERT OR IGNORE INTO source(browser_key,browser_name,profile_key,method) VALUES ('import','Imported file','import','import')`);
  const s = db.get(`SELECT id FROM source WHERE browser_key='import'`), last = new Map();
  for (const i of items) { const l = link(i.url); if (l) { const k = `${l.key}|${JSON.stringify(i.folder || [])}`; if (!last.has(k)) last.set(k, { ...i, nativeId: k, position: last.size }); } }
  return sync(db, s.id, [...last.values()], { now, trigger: 'import', partial: true });
}
function pick(db, ids) {
  const all = db.all(`SELECT b.id, b.url, ${TITLE} AS name, ${DESC} AS description, b.notes, b.favourite, b.added_at, b.modified_at FROM bookmark b WHERE b.trashed_at IS NULL ORDER BY b.id`), want = ids && new Set(ids);
  return all.filter((b) => !want || want.has(b.id)).map((b) => ({ ...b, marks: db.all('SELECT quote, comment FROM note WHERE bookmark_id=? ORDER BY block, start', b.id), due_at: db.get('SELECT due_at d FROM reminder WHERE bookmark_id=?', b.id)?.d, tags: db.all('SELECT t.name FROM bookmark_tag x JOIN tag t ON t.id=x.tag_id WHERE x.bookmark_id=? ORDER BY t.name', b.id).map((t) => t.name), folder: JSON.parse(db.get('SELECT folder_path f FROM placement WHERE bookmark_id=? ORDER BY removed_at IS NOT NULL, id LIMIT 1', b.id)?.f || '[]') }));
}
const iso = (ms) => (ms ? new Date(ms).toISOString() : ''), s = (ms) => (ms ? Math.floor(ms / 1000) : 0);
function toHtml(list) {
  const root = { dirs: new Map(), items: [] };
  for (const b of list) { let d = root; for (const f of b.folder) { if (!d.dirs.has(f)) d.dirs.set(f, { dirs: new Map(), items: [] }); d = d.dirs.get(f); } d.items.push(b); }
  const draw = (d, pad) => [...[...d.dirs].map(([n, x]) => `${pad}<DT><H3>${esc(n)}</H3>\n${pad}<DL><p>\n${draw(x, pad + '    ')}${pad}</DL><p>\n`), ...d.items.map((b) => `${pad}<DT><A HREF="${esc(b.url)}"${b.added_at ? ` ADD_DATE="${s(b.added_at)}"` : ''}${b.modified_at ? ` LAST_MODIFIED="${s(b.modified_at)}"` : ''}${b.tags.length ? ` TAGS="${esc(b.tags.join(','))}"` : ''}>${esc(b.name)}</A>\n${b.description ? `${pad}<DD>${esc(b.description)}\n` : ''}`)].join('');
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n${draw(root, '    ')}</DL><p>\n`;
}
/** A spreadsheet must never run a cell as a formula */
const cell = (v) => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`; return /[",\r\n;\t]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
const toCsv = (list) => '\uFEFF' + [['Name', 'URL', 'Description', 'Tags', 'Folder', 'Date added', 'Date modified', 'Notes'], ...list.map((b) => [b.name, b.url, b.description, b.tags.join(', '), b.folder.join(' / '), iso(b.added_at), iso(b.modified_at), b.notes])].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
const toJson = (list) => JSON.stringify({ app: 'Bookmark Saver', format: 1, bookmarks: list.map((b) => ({ name: b.name, url: b.url, description: b.description, notes: b.notes, tags: b.tags, folder: b.folder, favourite: !!b.favourite, highlights: b.marks, reminder: iso(b.due_at) || null, added: iso(b.added_at) || null, modified: iso(b.modified_at) || null })) }, null, 2);
/** A finished web page from a list of bookmarks, ready to share or print. No scripts, nothing is loaded from the internet. */
const toPage = (list, title) => `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title><style>:root{color-scheme:light dark}body{font:16px/1.55 system-ui,sans-serif;max-width:820px;margin:48px auto;padding:0 20px;background:light-dark(#f5f7fb,#0c1220);color:light-dark(#131c2e,#e7ecf5)}h1{font-size:28px;margin:0 0 24px}article{background:light-dark(#fff,#151d30);border:1px solid light-dark(#dde3ee,#283350);border-radius:12px;padding:16px 20px;margin:0 0 12px;break-inside:avoid}a{color:light-dark(#1d4fd7,#8fb0ff);font-weight:600;text-decoration:none;overflow-wrap:anywhere}p{margin:4px 0 0}small{color:light-dark(#526079,#a4b0c8);overflow-wrap:anywhere}</style></head><body><h1>${esc(title)}</h1>\n${list.map((b) => `<article><a href="${esc(/^https?:/i.test(b.url) ? b.url : '#')}" rel="noreferrer">${esc(b.name)}</a>${b.description ? `<p>${esc(b.description)}</p>` : ''}<small>${esc(b.url)}</small></article>`).join('\n')}\n</body></html>\n`;
module.exports = { toPage, parse, fromHtml, fromCsv, fromJson, preview, bring, pick, toHtml, toCsv, toJson };

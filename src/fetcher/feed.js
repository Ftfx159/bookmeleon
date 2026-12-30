// RSS and Atom: only the entries' ID, title and link are needed.
const names = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const text = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c) => c.replace(/&/g, '&amp;').replace(/</g, '&lt;')).replace(/<[^>]*>/g, ' ').replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(\w+));/gi, (m, d, h, n) => { if (n) return names[n] ?? m; const c = d ? Number(d) : parseInt(h, 16); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; }).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
function part(s, tag) { const a = s.search(new RegExp(`<${tag}[\\s>]`, 'i')); if (a < 0) return ''; const b = s.indexOf('>', a), c = s.toLowerCase().indexOf(`</${tag}`, b); return b < 0 || c < 0 ? '' : text(s.slice(b + 1, c)); }
function readFeed(xml) {
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml.slice(0, 5000))) return null; const low = xml.toLowerCase(), out = []; let at = 0;
  while (out.length < 500) { const i = low.slice(at).search(/<(item|entry)[\s>]/); if (i < 0) break; const a = at + i, tag = low[a + 1] === 'i' ? 'item' : 'entry', b = low.indexOf(`</${tag}>`, a); if (b < 0) break; const s = xml.slice(a, b); at = b + tag.length + 3; const title = part(s, 'title').slice(0, 300), link = part(s, 'link') || /<link[^>]*href=["']([^"']+)/i.exec(s)?.[1] || '', id = (part(s, 'guid') || part(s, 'id') || link || title).slice(0, 500); if (id) out.push({ id, title }); }
  return { title: part(xml.slice(0, 20000), 'title').slice(0, 300), entries: out };
}
module.exports = { readFeed };

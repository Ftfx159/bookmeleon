// Turns a page into plain text blocks. Scripts never run.
const { parse } = require('parse5');
const SKIP = new Set(['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'object', 'canvas', 'nav', 'footer', 'form', 'aside', 'button', 'select', 'dialog', 'head']);
const BLOCK = new Set(['p', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'td', 'th', 'tr', 'dt', 'dd', 'blockquote', 'pre', 'figcaption', 'div', 'section', 'article', 'main', 'summary', 'details', 'ul', 'ol', 'table', 'body', 'header', 'address', 'br', 'hr']);
const NOISE = /(^|[\s_-])(ad|ads|advert\w*|sponsor\w*|cookie\w*|consent\w*|gdpr|newsletter|popup|modal|breadcrumbs?|share|sharing|social|related|recommended|sidebar)([\s_-]|$)/i;
const at = (n, k) => n.attrs?.find((a) => a.name === k)?.value, tidy = (s) => s.replace(/\s+/g, ' ').trim(), LIMIT = 200000;
function* walk(root) { const todo = [root]; while (todo.length) { const n = todo.pop(); yield n; const c = n.childNodes || []; for (let i = c.length - 1; i >= 0; i--) todo.push(c[i]); } }
const hidden = (n) => at(n, 'hidden') !== undefined || at(n, 'aria-hidden') === 'true' || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(at(n, 'style') || '');
const plain = (n) => { let s = ''; for (const x of walk(n)) if (x.nodeName === '#text') s += x.value; return tidy(s); };
/** [{ s: which part of the page, t: text }] */
function blocks(root) {
  const out = []; let text = '', size = 0; const todo = [{ n: root, sig: '', main: root.nodeName === 'main' || root.nodeName === 'article', end: false }];
  const flush = (sig, name = '') => { const t = tidy(text); text = ''; if (t && size < LIMIT) { out.push(/^h[1-6]$/.test(name) ? { s: sig, t: t.slice(0, 5000), h: 1 } : { s: sig, t: t.slice(0, 5000) }); size += t.length; } };
  while (todo.length) {
    const { n, sig, main, end } = todo.pop(); if (end) { flush(sig, n.nodeName); continue; } if (n.nodeName === '#text') { text += n.value; continue; } if (!n.childNodes) continue;
    const name = n.nodeName, label = `${at(n, 'class') || ''} ${at(n, 'id') || ''}`.trim();
    if (n !== root && (SKIP.has(name) || (name === 'header' && !main) || hidden(n) || (NOISE.test(label) && !/^(main|article|body)$/.test(name)))) continue;
    const mine = label ? `${name}.${label.replace(/\s+/g, '.').slice(0, 80)}` : sig, block = BLOCK.has(name); if (block) { flush(sig); todo.push({ n, sig: mine, main, end: true }); }
    for (let i = n.childNodes.length - 1; i >= 0; i--) todo.push({ n: n.childNodes[i], sig: mine, main: main || name === 'main' || name === 'article', end: false });
  }
  flush(''); return out;
}
/** A price as a website writes it: 1299, 1,299.00 or 1.299,00 */
function amount(v) { let s = String(v ?? '').replace(/[^\d.,]/g, ''); const m = /[.,](\d{1,2})$/.exec(s), cents = m ? m[1] : ''; s = (m ? s.slice(0, m.index) : s).replace(/[.,]/g, ''); const n = s ? Number(`${s}.${cents || 0}`) : NaN; return n > 0 && n < 1e12 ? n : null; }
/** The price that shops publish for search engines. Nothing is guessed from the visible text. */
function offer(texts) {
  for (const text of texts) { let d; try { d = JSON.parse(text); } catch { continue; } const todo = [d]; let left = 5000;
    while (todo.length && left-- > 0) { const x = todo.shift(); if (!x || typeof x !== 'object') continue; const type = [x['@type']].flat(); if (type.some((t) => /^(Offer|AggregateOffer)$/.test(String(t)))) { const spec = [x.priceSpecification].flat()[0], n = amount(x.price ?? x.lowPrice ?? spec?.price); if (n) return { amount: n, currency: String(x.priceCurrency ?? spec?.priceCurrency ?? '') }; } todo.push(...Object.values(x)); } }
  return null;
}
function read(html, base) {
  const doc = /** @type {any} */ (parse(html)); let title = '', description = '', h1 = '', body = null, main = null, feed = null, icon = '', best = -1, lang = '', price = null, cost = null, money = ''; const articles = [], data = [];
  for (const n of walk(doc)) {
    const k = n.nodeName;
    if (k === 'title' && !title) title = plain(n); else if (k === 'html') lang = (at(n, 'lang') || '').slice(0, 20); else if (k === 'script') { if (/^application\/ld\+json/i.test(at(n, 'type') || '') && data.length < 20) data.push(n.childNodes?.[0]?.value || ''); } else if (k === 'meta') { const p = (at(n, 'property') || at(n, 'itemprop') || '').toLowerCase(); if (/^((product|og):price:amount|price)$/.test(p)) cost ??= amount(at(n, 'content')); if (/^((product|og):price:currency|pricecurrency)$/.test(p)) money ||= at(n, 'content') || ''; const w = (at(n, 'name') || at(n, 'property') || '').toLowerCase(), c = tidy(at(n, 'content') || ''); if (w === 'description' && c) description = c; else if (w === 'og:description' && !description) description = c; } else if (k === 'body') body = n; else if ((k === 'main' || at(n, 'role') === 'main') && !main && !hidden(n)) main = n; else if (k === 'article') articles.push(n); else if (k === 'h1' && !h1 && !hidden(n)) h1 = plain(n);
    else if (k === 'link' && !feed && /(^|\s)alternate(\s|$)/i.test(at(n, 'rel') || '') && /application\/(rss|atom)\+xml/i.test(at(n, 'type') || '')) try { const u = new URL(at(n, 'href') || '', base); if (/^https?:$/.test(u.protocol)) feed = u.href; } catch {}
  }
  for (const n of walk(doc)) if (n.nodeName === 'link' && /(^|\s)(icon|apple-touch-icon)(\s|$)/i.test(at(n, 'rel') || '') && !/svg/i.test(`${at(n, 'type')} ${at(n, 'href')}`)) try { const u = new URL(at(n, 'href') || '', base), size = parseInt(at(n, 'sizes') || '') || (/apple/i.test(at(n, 'rel') || '') ? 180 : 16), good = size <= 256 ? size : 1; if (/^https?:$/.test(u.protocol) && good > best) { best = good; icon = u.href; } } catch {}
  price = offer(data) || (cost ? { amount: cost, currency: money } : null); if (price && !/^[A-Z]{3}$/.test(price.currency)) price.currency = '';
  let list = main ? blocks(main) : articles.length === 1 ? blocks(articles[0]) : []; if (list.reduce((a, b) => a + b.t.length, 0) < 200 && body) list = blocks(body);
  return { title: title.slice(0, 1000), description: description.slice(0, 2000), h1: h1.slice(0, 500), feed, icon: icon || null, lang: /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(lang) ? lang : null, price, blocks: list };
}
module.exports = { read };

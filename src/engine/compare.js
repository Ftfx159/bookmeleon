// Did a page really change? Dates, clocks and counters do not count.
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const RULES = [[new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}(?:,?\\s+\\d{4})?\\b|\\b${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`, 'gi'), '#date'], [/\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?:[T ]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?|\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b/g, '#date'], [/\b\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\b\.?)?/gi, '#time'], [/\b(?:\d+|an?|one)\s+(?:sec(?:ond)?|min(?:ute)?|h(?:ou)?r|day|week|month|year)s?\s+ago\b|\b(?:just now|yesterday|today)\b/gi, '#ago'], [/\b\d[\d.,\s]*[kmb]?\+?\s*(?:views?|likes?|shares?|comments?|replies|reads?|votes?|followers|subscribers|downloads?|reviews?|ratings?|people|users|visitors|online|watching|points?|upvotes?|stars?)\b/gi, '#count'], [/\b(?:views?|likes?|shares?|comments?|replies|visitors|online|downloads?)\s*[:(]\s*\d[\d.,]*[kmb]?/gi, '#count']];
const norm = (t) => { for (const [re, to] of /** @type {[RegExp, string][]} */ (RULES)) t = t.replace(re, to); return t.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim(); };
const words = (t) => t.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]|[\p{L}\p{M}\p{N}#]+/gu) || [], size = (list) => list.reduce((n, b) => n + words(b.t).length, 0);
/** What is in a but not in b, counting repeats */
function minus(a, b, key) { const n = new Map(); for (const x of b) { const k = key(x); n.set(k, (n.get(k) || 0) + 1); } return a.filter((x) => { const k = key(x), c = n.get(k); if (c) { n.set(k, c - 1); return false; } return true; }); }
function compare(old, now, ignored = []) {
  const skip = new Set(ignored), keep = (l) => l.filter((b) => !skip.has(b.s)), k = (b) => (b.n ??= norm(b.t)), a = keep(old.blocks), b = keep(now.blocks), added = minus(b, a, k), removed = minus(a, b, k);
  const x = added.flatMap((i) => words(k(i))), y = removed.flatMap((i) => words(k(i))), id = (w) => w;
  return { added, removed, plus: minus(x, y, id).length, minus: minus(y, x, id).length, heading: norm(old.h1 || '') !== norm(now.h1 || '') && Boolean(now.h1) };
}
const enough = (d, level) => { const n = d.plus + d.minus; return level === 'high' ? n > 0 || d.heading : level === 'low' ? n >= 100 : n >= 20 || d.heading; };
/** Parts that already differ after ten minutes are adverts and the like, unless they are most of the page */
function noise(old, now) {
  const d = compare(old, now), total = size(now.blocks) || 1, out = new Set();
  for (const s of new Set([...d.added, ...d.removed].map((b) => b.s))) if (s && size(now.blocks.filter((b) => b.s === s)) < total * 0.3) out.add(s); return [...out].slice(0, 100);
}
const clean = (p) => JSON.stringify({ h1: p.h1, blocks: p.blocks.map(({ s, t }) => ({ s, t })) });
module.exports = { compare, enough, noise, norm, words, size, clean };

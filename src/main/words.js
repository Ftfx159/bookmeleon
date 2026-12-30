// The same language files as the window, for the tray and for notifications.
const fs = require('node:fs'), path = require('node:path'), at = path.join(__dirname, '..', 'ui', 'lang');
const all = {}, seen = {};
// each language is read when it is first needed
for (const l of ['en', 'ja', 'ko', 'de', 'fr']) Object.defineProperty(all, l, { enumerable: true, get: () => (seen[l] ??= JSON.parse(fs.readFileSync(path.join(at, l + '.json'), 'utf8'))) });
const pick = (setting) => (Object.hasOwn(all, setting ?? '') ? setting : 'en'), LOCALE = { en: 'en-US' };
function say(lang, key, v = {}) { const d = all[lang] || all.en; let s = v.n !== undefined && d[`${key}.other`] ? (new Intl.PluralRules(lang).select(v.n) === 'one' && d[`${key}.one`]) || d[`${key}.other`] : d[key]; s ??= all.en[key] ?? key; return s.replace(/\{(\w+)\}/g, (_, k) => (typeof v[k] === 'number' ? new Intl.NumberFormat(LOCALE[lang] || lang).format(v[k]) : v[k] ?? '')); }
/** 1299 and USD become $1,299.00 */
function money(lang, n, currency) { try { return new Intl.NumberFormat(LOCALE[lang] || lang, currency ? { style: 'currency', currency } : {}).format(n); } catch { return `${n} ${currency}`; } }
module.exports = { money, say, pick, all };

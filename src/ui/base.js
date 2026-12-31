// Small helpers for every screen. Text always goes in as text, never as HTML.
import { leave } from './motion.js';
/** The bookmarks that are being dragged now */
export const drag = { now: null };
const NS = 'http://www.w3.org/2000/svg';
export const h = (tag, props, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (['value', 'checked', 'disabled', 'selected', 'open'].includes(k)) e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat(3).filter((x) => x != null && x !== false)); return e;
};
const PATHS = { down: ['M12 4v11M7 10.5l5 5 5-5M5 20h14'], book: ['M6 4h12v16l-6-4-6 4z'], all: ['M4 6h16M4 12h16M4 18h16'], star: ['m12 4 2.5 5.2 5.5.8-4 4 1 5.6-5-2.7-5 2.7 1-5.6-4-4 5.5-.8z'], bell: ['M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 21h4'], folder: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'], globe: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18'], clean: ['M4 20h16M6 16l8-8 4 4-6 6H8z'], clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2'], gear: ['M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2'], find: ['M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12M20 20l-4.5-4.5'], plus: ['M12 5v14M5 12h14'], ok: ['m5 12 5 5 9-10'], plug: ['M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4'], tag: ['M4 4h7l9 9-7 7-9-9zM8 8h.01'], x: ['M6 6l12 12M18 6 6 18'], warn: ['M12 4 2.8 20h18.4zM12 10v4M12 17h.01'], off: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12h8'], bolt: ['M13 3 5 14h6l-1 7 8-11h-6z'], more: ['M5 12h.01M12 12h.01M19 12h.01'], trash: ['M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'], home: ['M4 11 12 4l8 7v9h-5v-6H9v6H4z'], cards: ['M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'], read: ['M12 6C10 4.500 7 4 3 4.500v14c4-.5 7 0 9 1.500 2-1.500 5-2 9-1.500v-14C17 4 14 4.500 12 6zM12 6v14'], open: ['M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'], share: ['M12 15V4M8 7.500 12 4l4 3.500M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7'], lock: ['M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3'], alarm: ['M12 6a7 7 0 1 0 0 14 7 7 0 0 0 0-14M12 9.500V13l2.500 1.500M4 6.500 7 4M20 6.500 17 4'], pen: ['M5 19l1-4L16 5l3 3L9 18zM14 7l3 3'], again: ['M19 12a7 7 0 1 1-2-5l2 2M19 4v5h-5'], eye: ['M3 12c2.500-4.500 5.500-6 9-6s6.500 1.500 9 6c-2.500 4.500-5.500 6-9 6s-6.500-1.500-9-6M12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5'], save: ['M12 4v11M8 11.500l4 3.500 4-3.500M5 19h14'] };
export const icon = (n, full) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); if (full) s.classList.add('full'); for (const d of PATHS[n]) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); } return s; };

// ---------- language, numbers and dates
export const LANGS = [['en', 'English (US)'], ['ja', '日本語'], ['ko', '한국어'], ['de', 'Deutsch'], ['fr', 'Français']];
let words = {}, spare = {}; export let lang = 'en', place = 'en';
export async function language(setting) {
  lang = LANGS.some(([k]) => k === setting) ? setting : 'en'; const own = navigator.language; place = lang === 'en' ? 'en-US' : own.toLowerCase().startsWith(lang) ? own : lang; const load = async (l) => (await fetch(`lang/${l}.json`)).json(); spare = await load('en'); words = lang === 'en' ? spare : await load(lang); document.documentElement.lang = lang; document.title = t('app');
}
export const num = (n) => new Intl.NumberFormat(place).format(n);
export function t(key, v = {}) { let s = v.n !== undefined && words[`${key}.other`] ? (new Intl.PluralRules(lang).select(v.n) === 'one' && words[`${key}.one`]) || words[`${key}.other`] : words[key]; s ??= spare[key] ?? key; return s.replace(/\{(\w+)\}/g, (_, k) => (typeof v[k] === 'number' ? num(v[k]) : v[k] ?? '')); }
export const full = (ms) => new Intl.DateTimeFormat(place, { dateStyle: 'long', timeStyle: 'short' }).format(ms), day = (ms) => new Intl.DateTimeFormat(place, { dateStyle: 'medium' }).format(ms);
export function ago(ms) {
  if (!ms) return ''; const s = (ms - Date.now()) / 1000, a = Math.abs(s), r = new Intl.RelativeTimeFormat(place, { numeric: 'auto', style: 'short' }); if (a < 60) return r.format(0, 'second'); if (a < 3600) return r.format(Math.round(s / 60), 'minute'); if (a < 86400) return r.format(Math.round(s / 3600), 'hour'); if (a < 7 * 86400) return r.format(Math.round(s / 86400), 'day');
  return new Intl.DateTimeFormat(place, new Date(ms).getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { month: 'short', year: 'numeric' }).format(ms);
}
export const month = (ms) => new Intl.DateTimeFormat(place, { month: 'long', year: 'numeric' }).format(ms), shortMonth = (ms) => new Intl.DateTimeFormat(place, { month: 'short' }).format(ms);
/** 1299 and USD become $1,299.00 */
export function money(n, currency) { try { return new Intl.NumberFormat(place, currency ? { style: 'currency', currency } : {}).format(n); } catch { return `${n} ${currency}`; } }
export const clock = (hhmm) => { const [a, b] = hhmm.split(':').map(Number), d = new Date(); d.setHours(a, b, 0, 0); return new Intl.DateTimeFormat(place, { timeStyle: 'short' }).format(d); };

// ---------- asking the app
export const api = new Proxy({}, { get: (_, n) => async (...a) => { const r = await window.bs[n](...a); if ('error' in r) throw Object.assign(new Error(r.error), { code: r.error }); return r.value; } });
export const oops = (e) => { say(t(e?.code === 'STOPPED' ? 'stopped' : 'failed')); };
/** Runs something for a button and shows that it is working */
export const busy = (fn) => async (ev) => { const b = ev.currentTarget; if (b.getAttribute('aria-busy') === 'true') return; b.setAttribute('aria-busy', 'true'); try { await fn(ev); } catch (e) { oops(e); } finally { b.removeAttribute('aria-busy'); } };

// ---------- messages and dialogs
let gone = 0;
export function say(text, action, fn) {
  const box = document.getElementById('say'); clearTimeout(gone); box.replaceChildren(h('div', { class: 'say' }, h('span', null, text), action && h('button', { class: 'btn', onclick: () => { box.replaceChildren(); Promise.resolve(fn()).catch(oops); } }, action), h('button', { class: 'plain', 'aria-label': t('close'), onclick: () => away() }, icon('x')))); const me = box.firstChild, away = () => leave(me, () => me.remove());
  const wait = () => { gone = setTimeout(() => (box.matches(':hover') || box.contains(document.activeElement) ? wait() : away()), action ? 10000 : 5000); }; wait();
}
/** A dialog. "build" returns its content; closing gives back what was passed to "end". */
export function dialog(title, build, { wide, kind } = {}) {
  return new Promise((done) => { const back = document.activeElement, id = `dlg${++field.n}`; let value; const d = h('dialog', { class: kind || (wide ? 'wide' : ''), 'aria-labelledby': id }), end = (v) => { value = v; d.close(); }; d.append(h('h1', { id }, title), ...[build(end)].flat()); d.addEventListener('close', () => { setTimeout(() => d.remove(), 170); if (back?.isConnected) back.focus(); done(value); }); for (const x of document.querySelectorAll('dialog:not([open])')) x.remove(); document.body.append(d); d.showModal(); });
}
/** What everybody should know before using the app. The installer shows the same list. */
export const FACTS = 14, facts = () => h('ul', { class: 'facts' }, Array.from({ length: FACTS }, (_, i) => h('li', null, t(`p.${i + 1}`)))), goodToKnow = () => dialog(t('set.privacy'), (end) => [facts(), buttons(h('button', { class: 'btn go', onclick: () => end() }, t('close')))], { wide: true });
export const buttons = (...b) => h('div', { class: 'foot' }, ...b), ask = (title, text, yes, danger) => dialog(title, (end) => [h('p', { class: 'soft' }, text), buttons(h('button', { class: 'btn', onclick: () => end(false) }, t('cancel')), h('button', { class: `btn ${danger ? 'danger' : 'go'}`, onclick: () => end(true) }, yes))]);
export const field = (label, input, hint) => { const id = `f${++field.n}`; input.id = id; if (hint) input.setAttribute('aria-describedby', id + 'h'); return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint && h('p', { class: 'soft small', id: id + 'h' }, hint)); }; field.n = 0;
export const choose = (label, options, value, onchange) => h('select', { 'aria-label': label, onchange: (e) => onchange?.(e.target.value, e) }, options.map(([v, text]) => h('option', { value: v, selected: String(v) === String(value) }, text)));
export const toggle = (label, on, onchange) => h('input', { type: 'checkbox', role: 'switch', class: 'switch', 'aria-label': label, checked: Boolean(on), onchange: async (e) => { const b = e.target; try { await onchange(b.checked, b); } catch (x) { b.checked = !b.checked; oops(x); } } });
export const nothing = (title, text, ...more) => h('div', { class: 'nothing' }, h('h2', null, title), text && h('p', { class: 'soft' }, text), more);
export const letter = (s) => { const g = [...new Intl.Segmenter(lang, { granularity: 'grapheme' }).segment(String(s || '').trim())].find((x) => /[\p{L}\p{N}]/u.test(x.segment)); return h('span', { class: 'ico', 'aria-hidden': 'true' }, (g?.segment || '#').toLocaleUpperCase(place)); };
/** The website's own icon if there is one, otherwise the first letter */
const plainPic = (b) => (b.icon && b.host ? h('span', { class: 'ico pic', 'aria-hidden': 'true' }, h('img', { src: `icon/${encodeURIComponent(b.host)}`, alt: '', draggable: 'false', onerror: (e) => e.target.closest('.ico')?.replaceWith(letter(b.title)) })) : letter(b.title));
/** The same, with a red exclamation mark when the link has a problem */
export const pic = (b) => (b.problem ? h('span', { class: 'flagged' }, plainPic(b), h('span', { class: 'flag', role: 'img', 'aria-label': t(`why.${b.link_why}`), title: t(`why.${b.link_why}`) }, '!')) : plainPic(b));
/** Marks the searched words in a name, as text pieces */
export function marked(text, terms) { const list = terms.filter((x) => x.length > 0).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); if (!list.length) return [text]; return text.split(new RegExp(`(${list.join('|')})`, 'giu')).map((p, i) => (i % 2 ? h('mark', null, p) : p)); }
export const terms = (q) => (q.match(/"[^"]*"|\S+/g) || []).filter((x) => !/^-|^(site|tag|folder|browser|added|is):/i.test(x)).map((x) => x.replace(/"/g, ''));
export const about = (s) => (s.kind === 'price' ? t(s.was ? 'change.price' : 'change.priceNow', { now: money(s.amount, s.currency), was: money(s.was, s.currency) }) : s.kind === 'appears' || s.kind === 'gone' ? t(`change.${s.kind}`, { word: s.word }) : s.kind === 'feed' ? t('change.feed', { n: s.n }) : [s.heading && t('change.heading'), s.plus && t('change.plus', { n: s.plus }), s.minus && t('change.minus', { n: s.minus })].filter(Boolean).join(', '));
export const EVERY = [60, 180, 360, 720, 1440, 10080];

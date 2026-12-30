// Overview, reading a saved page, prices and what to watch for.
import { h, icon, t, num, ago, month, shortMonth, money, api, oops, busy, say, dialog, buttons, field, choose, nothing, pic, marked, terms } from './base.js';
export const page = (title, lead, ...kids) => h('div', { class: 'page' }, h('div', { class: 'wrap' }, h('h1', null, title), lead && h('p', { class: 'lead' }, lead), ...kids));
/** A page that draws itself again when something changed, and keeps its scroll position and focus */
export const live = (draw) => { const box = h('div', { class: 'main' }); let n = 0, dead = false; const refresh = async () => { const g = ++n; let el; try { el = await draw(refresh); } catch (e) { return oops(e); } if (g !== n || dead) return; const y = box.firstChild?.scrollTop || 0, f = box.contains(document.activeElement) ? document.activeElement.getAttribute('data-k') : null; box.replaceChildren(el); el.scrollTop = y; if (f) box.querySelector(`[data-k="${CSS.escape(f)}"]`)?.focus(); }; refresh(); return { el: box, refresh, end: () => { dead = true; } }; };


// ---------- a saved page, read without the internet
export async function reader(id, text = '') {
  const c = await api.copyOf(id); if (!c) return say(t('read.none')); const marks = terms(text), minutes = Math.max(1, Math.round(c.words / (/^(ja|zh)/i.test(c.lang || '') ? 500 : 230)));
  await dialog(c.title, (end) => { const go = (fn) => busy(async () => { if (!(await fn())) say(t('open.no')); }); return [h('div', { class: 'topline' }, pic({ ...c, icon: false }), h('div', { class: 'mid' }, h('b', { class: 'cut' }, c.host || c.url), h('div', { class: 'soft small' }, t('read.saved', { date: ago(c.saved_at) }), ' · ', t('read.min', { n: minutes }))), h('button', { class: 'btn small', onclick: go(() => api.open(id)) }, icon('open'), t('open')), h('button', { class: 'btn small', onclick: go(() => api.archive(id)) }, t('read.archive')), h('button', { class: 'plain', autofocus: true, 'aria-label': t('close'), title: t('close'), onclick: () => end() }, icon('x'))),
    h('div', { class: 'text', tabindex: '0' }, h('article', { lang: c.lang }, h('h1', null, c.h1 || c.title), c.blocks.filter((b, i) => !(i < 3 && b.t === c.h1)).map((b) => h(b.h ? 'h2' : 'p', null, marked(b.t, marks))), h('p', { class: 'soft small', lang: document.documentElement.lang }, t('read.note'))))]; }, { kind: 'reader' });
}

// ---------- prices and what to watch for
/** A thin line of the prices so far, with the newest one in words */
export function spark(list) {
  const NS = 'http://www.w3.org/2000/svg', now = list.at(-1), same = list.filter((p) => p.currency === now.currency), v = same.map((p) => p.amount), lo = Math.min(...v), hi = Math.max(...v), a = same[0].at, b = Math.max(now.at, Date.now()), x = (p) => ((p - a) / (b - a || 1)) * 100, y = (n) => 34 - ((n - lo) / (hi - lo || 1)) * 28;
  const box = h('div', null, h('div', { class: 'sub' }, t('price.now')), h('div', { class: 'price' }, money(now.amount, now.currency))); if (new Set(v).size < 2) return box;
  const svg = document.createElementNS(NS, 'svg'), line = document.createElementNS(NS, 'path'), base = document.createElementNS(NS, 'line'), label = t('price.range', { low: money(lo, now.currency), high: money(hi, now.currency) }); for (const [k, w] of Object.entries({ class: 'spark', viewBox: '0 0 100 40', preserveAspectRatio: 'none', role: 'img', 'aria-label': `${t('price.history')}: ${label}` })) svg.setAttribute(k, w); for (const [k, w] of Object.entries({ x1: 0, x2: 100, y1: 39, y2: 39 })) base.setAttribute(k, String(w));
  line.setAttribute('d', same.map((p, i) => `${i ? `H${x(p.at)}V` : `M${x(p.at)} `}${y(p.amount)}`).join('') + 'H100'); svg.append(base, line); box.append(svg, h('div', { class: 'soft small' }, label), h('details', { class: 'small' }, h('summary', null, t('price.history')), h('ul', null, same.slice(-20).reverse().map((p) => h('li', null, `${ago(p.at)}: ${money(p.amount, p.currency)}`))))); return box;
}
const RULES = ['any', 'drop', 'below', 'appears', 'gone'];
/** Choose between every change, a price, or a word */
export function ruleBox(d, again) {
  const r = d.watch.rule, at = !r ? 'any' : r.kind === 'price' ? (r.below ? 'below' : 'drop') : r.kind, put = async (rule) => { await api.watch({ ids: [d.id] }, { rule }); await again(); };
  const pick = choose(t('rule.label'), RULES.map((k) => [k, t(`rule.${k}`)]), at, async (k) => { try {
    if (k === 'any') return await put(null); if (k === 'drop') return await put({ kind: 'price', below: null });
    const f = h('input', k === 'below' ? { type: 'number', min: '0.01', step: 'any', required: true, value: d.watch.price ?? '' } : { type: 'text', maxlength: 100, required: true }), v = await dialog(t(`rule.${k}`), (end) => h('form', { onsubmit: (e) => { e.preventDefault(); if (f.value.trim()) end(f.value.trim()); } }, field(t(k === 'below' ? 'rule.belowAsk' : 'rule.wordAsk'), f), buttons(h('button', { type: 'button', class: 'btn', onclick: () => end() }, t('cancel')), h('button', { class: 'btn go' }, t('save')))));
    if (v) await put(k === 'below' ? { kind: 'price', below: Number(v) } : { kind: k, word: v }); else pick.value = at;
  } catch (e) { pick.value = at; oops(e); } });
  return h('div', null, h('div', { class: 'line' }, t('rule.label'), pick), at === 'below' ? h('p', { class: 'soft small' }, t('rule.belowIs', { price: money(r.below, d.watch.currency) })) : at === 'appears' || at === 'gone' ? h('p', { class: 'soft small wrapany' }, t(`rule.${at}Is`, { word: r.word })) : '');
}

// ---------- overview
export const home = (ctx) => live(async () => {
  const d = await api.home(); if (!d.total) return page(t('home.title'), '', nothing(t('empty.title'), t('empty.text'), h('div', { class: 'acts' }, h('button', { class: 'btn go', onclick: () => ctx.go('browsers') }, t('empty.browsers')))));
  const stat = (ic, n, k, fn) => h('button', { class: 'stat', onclick: fn }, icon(ic), h('b', null, num(n)), h('span', { class: 'soft small' }, t(k))), find = (text) => () => ctx.go('library', undefined, text), box = (title, ...k) => h('section', { class: 'tilebox' }, h('h2', null, title), ...k), mini = (b) => h('button', { class: 'mini', onclick: busy(async () => { if (!(await api.open(b.id))) say(t('open.no')); }) }, pic(b), h('span', { class: 'mid' }, h('b', { class: 'cut lines1' }, b.title), h('span', { class: 'soft small cut lines1' }, b.host || b.url)), h('span', { class: 'soft small' }, ago(b.added_at)));
  const top = Math.max(...d.months.map((m) => m.n), 1), tidy = h('div', { class: 'chips' }, h('span', { class: 'soft small', role: 'status' }, t('loading')));
  api.health().then((x) => { const l = [[x.duplicates, 'home.dup', () => ctx.go('clean', undefined, 'dup')], [x.dead, 'home.dead', () => ctx.go('clean', undefined, 'dead')], [x.untagged, 'home.untagged', () => ctx.go('clean', undefined, 'sort')]].filter((a) => a[0]); tidy.replaceChildren(...(l.length ? l.map(([n, k, fn]) => h('button', { class: 'chip', onclick: fn }, t(k, { n }))) : [h('span', { class: 'state good' }, icon('ok'), t('home.fine'))])); }, () => tidy.replaceChildren());
  const chart = h('div', { class: 'chart', role: 'list', 'aria-label': t('home.chart') }, d.months.map((m) => { const bar = h('i'); bar.style.height = m.n ? `${Math.max(3, (m.n / top) * 82)}%` : '1px'; const text = `${month(m.at)}: ${t('list.n', { n: m.n })}`; return h('div', { class: `colm${m.n ? '' : ' zero'}`, role: 'listitem', tabindex: '0', 'aria-label': text }, h('span', { class: 'tip2', 'aria-hidden': 'true' }, text), bar); }));
  return page(t('home.title'), '', h('div', { class: 'stats' }, stat('book', d.total, 'home.total', find('')), stat('read', d.saved, 'home.saved', find('is:saved')), stat('bell', d.watched, 'home.watched', find('is:watched')), stat('clock', d.forgotten, 'home.forgotten', find('is:forgotten'))),
    h('div', { class: 'duo' }, box(t('home.chart'), chart, h('div', { class: 'axis soft small', 'aria-hidden': 'true' }, h('span', null, shortMonth(d.months[0].at)), h('span', null, shortMonth(d.months.at(-1).at)))), box(t('home.recent'), d.recent.map(mini)), d.again.length ? box(t('home.again'), h('p', { class: 'soft small' }, t('home.againText')), d.again.map(mini)) : '', box(t('home.sites'), d.sites.map((s) => h('button', { class: 'mini', onclick: find(`site:${s.host}`) }, pic({ host: s.host, title: s.host, icon: s.icon }), h('span', { class: 'mid cut' }, s.host), h('span', { class: 'soft small' }, num(s.n)))))), h('section', { class: 'tilebox duo1' }, h('h2', null, t('home.tidy')), tidy));
});

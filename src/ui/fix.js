// A bookmark with a problem: what is wrong, and every way to repair it.
import { h, icon, t, ago, api, oops, busy, say, dialog, buttons, field } from './base.js';
import { toTrash } from './library.js';
import { reader } from './extras.js';
/** After a repair: say what happened and offer to take it back */
export async function repaired(ctx, text, id) { const l = (await api.repairs()).filter((r) => !id || r.bookmark === id), ids = id ? l.slice(0, 1).map((r) => r.id) : l.filter((r) => r.at === l[0].at).map((r) => r.id); say(text, t('undo'), async () => { say(t((await api.repairUndo(ids)) ? 'fix.undone' : 'fix.undoNo')); await ctx.changed(); }); await ctx.changed(id); }
async function moveTo(ctx, id, url) { const r = await api.linkMove(id, url); await repaired(ctx, t(r.joined ? 'fix.joined' : 'fix.done'), r.id); }
const useNew = (ctx, b) => moveTo(ctx, b.id, b.link_to);
/** Tries likely addresses on the same website, then lets the user choose */
async function find(ctx, b) {
  const l = await api.linkIdeas(b.id); if (!l.length) return say(t('fix.none'), t('read.archive'), () => api.archive(b.id));
  const url = await dialog(t('fix.find'), (end) => [h('p', { class: 'soft' }, t('fix.found')), h('div', { class: 'card' }, l.map((x) => h('button', { class: 'item pick two', onclick: () => end(x.url) }, h('div', { class: 'mid' }, h('b', { class: 'cut' }, x.title), h('div', { class: 'soft small wrapany' }, x.url)), x.same || x.home ? h('span', { class: 'chip' }, x.same && icon('ok'), t(x.same ? 'fix.same' : 'fix.home')) : ''))), buttons(h('button', { class: 'btn', onclick: () => end() }, t('cancel')))]); if (url) await moveTo(ctx, b.id, url);
}
async function change(ctx, b) {
  await dialog(t('fix.change'), (end) => { const u = h('input', { type: 'text', inputmode: 'url', value: b.link_to || b.url, spellcheck: 'false', autocomplete: 'off' }), bad = h('p', { class: 'bad', role: 'alert' }); return h('form', { onsubmit: async (e) => { e.preventDefault(); const s = u.value.trim(); try { await moveTo(ctx, b.id, /^[\w-]+(\.[\w-]+)+([/?#:].*)?$/.test(s) ? `https://${s}` : s); end(); } catch (x) { if (x.code !== 'BAD_LINK') return oops(x); bad.textContent = t('add.bad'); u.setAttribute('aria-invalid', 'true'); u.focus(); } } }, field(t('add.url'), u), bad, buttons(h('button', { type: 'button', class: 'btn', onclick: () => end() }, t('cancel')), h('button', { class: 'btn go' }, t('save')))); });
}
const facts = (b) => [b.link_fail_first && t('fix.since', { date: ago(b.link_fail_first) }), b.link_state !== 'moved' && b.link_ok_at && t('fix.worked', { date: ago(b.link_ok_at) })].filter(Boolean).join(' · ');
const words = (b) => [h('b', null, t(`why.${b.link_why}`)), h('p', { class: 'small' }, t(`whyText.${b.link_why}`)), b.link_state === 'moved' ? h('p', { class: 'small wrapany' }, b.link_to) : '', facts(b) && h('p', { class: 'soft small' }, facts(b))];
/** The one thing that helps most, as a button */
export const best = (ctx, b, more = '') => (b.link_state === 'moved' ? h('button', { class: `btn go${more}`, 'data-k': `fix${b.id}`, onclick: busy(() => useNew(ctx, b)) }, t('fix.use')) : h('button', { class: `btn go${more}`, 'data-k': `fix${b.id}`, onclick: busy(() => fixDialog(ctx, b.id)) }, t('fix.fix')));
export async function fixDialog(ctx, id) {
  const b = await api.details(id); if (!b?.link_why) return; const moved = b.link_state === 'moved', does = { use: () => useNew(ctx, b), find: () => find(ctx, b), archive: async () => { if (!(await api.archive(id))) say(t('open.no')); }, read: () => reader(id), again: async () => { await api.linkCheck(id); say(t('fix.asked')); }, change: () => change(ctx, b), ignore: async () => { await api.linkIgnore({ ids: [id] }); say(t('fix.ignored'), t('undo'), async () => { await api.linkIgnore({ ids: [id] }, false); await ctx.changed(); }); await ctx.changed(); }, trash: () => toTrash({ ids: [id] }, ctx.changed) };
  const k = await dialog(b.title, (end) => {
    const go = (key, ic, label, text) => h('button', { class: 'nav', onclick: busy(async (e) => { if (key !== 'find') return end(key); const me = e.currentTarget, d = me.closest('dialog'); d.classList.add('waiting'); try { await find(ctx, b); } finally { d.classList.remove('waiting'); } end(); }) }, icon(ic), h('span', { class: 'mid' }, t(label), text && h('span', { class: 'soft small blocky' }, text)));
    return [h('div', { class: 'alarm' }, icon('warn'), h('div', { class: 'mid' }, words(b))), h('div', { class: 'stack' }, moved ? go('use', 'ok', 'fix.use') : go('find', 'find', 'fix.find', t('fix.findText')), !moved && go('archive', 'clock', 'read.archive'), b.copy && go('read', 'read', 'read.open'), go('again', 'again', 'fix.again'), go('change', 'pen', 'fix.change'), go('ignore', 'off', 'fix.ignore'), go('trash', 'trash', 'delete')), buttons(h('button', { class: 'btn', onclick: () => end() }, t('close')))];
  }); if (k) await does[k]();
}
/** The red box in the details of a bookmark */
export const alarm = (ctx, d) => (d.problem ? h('section', { class: 'alarm', 'aria-label': t(`why.${d.link_why}`) }, icon('warn'), h('div', { class: 'mid' }, words(d), h('div', { class: 'acts' }, best(ctx, d, ' small'), d.link_state === 'moved' ? h('button', { class: 'btn small', onclick: busy(() => fixDialog(ctx, d.id)) }, t('more')) : ''))) : '');

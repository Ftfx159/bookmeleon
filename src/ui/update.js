// A newer version of the app: what it is, how far the download is, and installing it when the user says so.
import { h, t, api, say, busy, dialog, buttons } from './base.js';
const why = (e) => t({ UPDATE_ASK: 'new.noAsk', UPDATE_LOAD: 'new.noLoad', UPDATE_FILE: 'new.noFile' }[e?.code] || 'failed');
let shown = null; export const progress = (n) => shown?.(n);
export function updateDialog(v) {
  if (document.querySelector('dialog[open]')) return; const bar = h('progress', { max: 100, value: 0, 'aria-label': t('new.title', { v }) }), line = h('p', { class: 'soft small', role: 'status' }), box = h('div', { class: 'loading', hidden: true }, bar, line);
  return dialog(t('new.title', { v }), (end) => { const go = h('button', { class: 'btn go', onclick: async () => {
    go.disabled = true; box.hidden = false; line.classList.remove('red'); line.textContent = t('new.loading', { p: 0 }); shown = (p) => { bar.value = p; line.textContent = t('new.loading', { p }); };
    try { await api.getNew(); if (!go.isConnected || !go.closest('dialog').open) return; line.textContent = t('new.install'); await api.installNew(); } catch (e) { if (go.isConnected) { line.textContent = why(e); line.classList.add('red'); go.disabled = false; } } finally { shown = null; }
  } }, t('new.do')); return [h('p', { class: 'soft' }, t('new.text')), box, buttons(h('button', { class: 'btn left', onclick: busy(() => api.whatsNew()) }, t('new.what')), h('button', { class: 'btn', onclick: () => end() }, t('new.later')), go)]; });
}
/** The button in Settings */
export const checkButton = () => h('button', { class: 'btn', onclick: busy(async () => { try { const v = await api.lookNew(); if (v) updateDialog(v); else say(t('new.latest')); } catch (e) { say(why(e)); } }) }, t('new.check'));

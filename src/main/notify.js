// Windows notifications. A click must also work after the app was closed, so the notification carries our own number.
const { say, money } = require('./words');
const CLSID = '{7B0F3E0B-5E0C-4C6B-9A53-1E7B5B0E6C41}'; // fixed: Windows uses it to start the app from an old notification
const text = (s, max = 200) => String(s ?? '').replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').slice(0, max).toWellFormed().replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const args = (action, change) => `type=action&amp;action=${action}${change ? `&amp;change=${change}` : ''}`;
function about(lang, s) { if (s.kind === 'price') return say(lang, s.was ? 'change.price' : 'change.priceNow', { now: money(lang, s.amount, s.currency), was: money(lang, s.was, s.currency) }); if (s.kind === 'appears' || s.kind === 'gone') return say(lang, `change.${s.kind}`, { word: s.word }); if (s.kind === 'feed') return say(lang, 'change.feed', { n: s.n }); return [s.heading ? say(lang, 'change.heading') : '', s.plus ? say(lang, 'change.plus', { n: s.plus }) : '', s.minus ? say(lang, 'change.minus', { n: s.minus }) : ''].filter(Boolean).join(', '); }
function toast(lang, n) {
  if (n.kind === 'remind') return note(text(n.title, 100), text(say(lang, 'remind.toast')), args(4, n.id), [[say(lang, 'remind.tomorrow'), args(5, n.id)]]); if (n.kind === 'reminds') return note(text(say(lang, 'remind.many', { n: n.n }), 100), text(say(lang, 'remind.toast')), args(6), []);
  if (n.kind === 'newer') return note(text(say(lang, 'new.title', { v: n.version }), 100), text(say(lang, 'new.toast')), args(8), []);
  if (n.kind === 'problem') return note(text(n.title, 100), text(say(lang, 'notice.problem', { why: say(lang, `why.${n.why}`) })), args(7), []); if (n.kind === 'problems') return note(text(say(lang, 'notice.problems', { n: n.n }), 100), text(say(lang, 'notice.problemsText')), args(7), []);
  const [title, body, open, see] = n.kind === 'one' ? [n.title, about(lang, n.summary), args(0, n.id), args(1, n.id)] : n.kind === 'many' ? [say(lang, 'notice.many', { n: n.n }), say(lang, 'notice.manyText'), args(2), null] : [n.title, n.text, args(3), null];
  return note(text(title, 100), text(body), open, see ? [[say(lang, 'notice.see'), see]] : []);
}
/** Everything given here is already safe, except the words on the buttons */
const note = (title, body, open, acts) => `<toast launch="${open}"><visual><binding template="ToastGeneric"><text>${title}</text><text>${body}</text></binding></visual>${acts.length ? `<actions>${acts.map(([w, a]) => `<action content="${text(w)}" arguments="${a}" activationType="foreground"/>`).join('')}</actions>` : ''}</toast>`;
/** What was clicked? Only our own small numbers are believed. */
function clicked(raw) { const v = new URLSearchParams(String(raw ?? '')), a = v.get('action'), c = Number(v.get('change')), change = Number.isSafeInteger(c) && c > 0 ? c : null; return a === '0' && change ? { do: 'open', change } : a === '1' || a === '2' ? { do: 'updates', change } : a === '3' ? { do: 'browsers' } : a === '4' && change ? { do: 'visit', id: change } : a === '5' && change ? { do: 'later', id: change } : a === '6' ? { do: 'reminders' } : a === '7' ? { do: 'problems' } : a === '8' ? { do: 'update' } : { do: 'show' }; }
module.exports = { CLSID, toast, clicked, about };

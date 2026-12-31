// Movement with a purpose: where something came from, what is new, what is selected. Off when Windows asks for less motion.
const calm = matchMedia('(prefers-reduced-motion: reduce)'), OUT = 'cubic-bezier(.2,.8,.2,1)', places = new Map();
export const still = () => calm.matches;
const run = (el, frames, o) => (still() || !el?.isConnected ? null : el.animate(frames, { easing: OUT, fill: 'backwards', ...o }));
/** Things arrive one after the other, the first ones only, so nobody has to wait */
export function enter(els, { gap = 26, by = 10 } = {}) { [...els].slice(0, 14).forEach((e, i) => run(e, [{ opacity: 0, translate: `0 ${by}px` }, { opacity: 1, translate: '0 0' }], { duration: 300, delay: i * gap })); }
/** The mark of the selected item moves over from the item selected before */
export function glide(key, el) {
  if (!el) return void places.delete(key); const now = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth }, was = places.get(key); places.set(key, now); if (!was || !now.w || (was.x === now.x && was.y === now.y)) return;
  run(el, [{ translate: `${was.x - now.x}px ${was.y - now.y}px`, width: `${was.w}px` }, { translate: '0 0', width: `${now.w}px` }], { duration: 260, pseudoElement: '::before' });
}
/** Something that just arrived from a browser lights up once */
export function flash(el) { run(el, [{ backgroundColor: '#cfdcfd' }, { backgroundColor: '#cfdcfd', offset: 0.35 }, { backgroundColor: 'transparent' }], { duration: 1800, easing: 'ease-out', fill: 'none' }); }
export const pop = (el) => run(el, [{ scale: 1 }, { scale: 1.35, offset: 0.4 }, { scale: 1 }], { duration: 340 });
export const swap = (el, from = 8) => run(el, [{ opacity: 0, translate: `${from}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 220 });
/** Leaves, then is removed. Without motion it is removed at once. */
export function leave(el, done) { const a = run(el, [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '0 8px' }], { duration: 150, easing: 'ease-in', fill: 'forwards' }); if (a) a.finished.then(done, done); else done(); }
/** Counts up to a number. "show" writes it the way the language does. */
export function count(el, n, show) { if (still() || n < 2 || document.hidden) return void (el.textContent = show(n)); const t0 = performance.now(), step = (t) => { const p = Math.min(1, (t - t0) / 550); el.textContent = show(Math.round(n * (1 - (1 - p) ** 3))); if (p < 1 && el.isConnected) requestAnimationFrame(step); else el.textContent = show(n); }; el.textContent = show(0); requestAnimationFrame(step); }

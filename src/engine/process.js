// The separate process that owns the library.
const { Service } = require('./service'), { roots } = require('./paths'), at = /** @type {any} */ (process).parentPort, o = JSON.parse(process.argv[2]);
let port = null, next = 0, idle, coming = null; const waiting = new Map(), REST = o.options.rest || 60000;
/** The website process is started when it is needed and stopped when there is nothing left to ask. */
const join = () => (coming ||= new Promise((yes) => { const t = setTimeout(() => arrived(null), 15000), arrived = (p) => { clearTimeout(t); coming = null; join.done = null; port = p; yes(p); }; join.done = arrived; at.postMessage({ event: 'need', data: {} }); }));
/** @type {any} */ join.done = null;
const lost = () => { for (const d of [...waiting.values()]) d({ error: 'NETWORK' }); port = null; };
const rest = () => { clearTimeout(idle); idle = setTimeout(() => { if (port && !waiting.size) { port = null; at.postMessage({ event: 'idle', data: {} }); } }, REST); };
/** Ask the website process. If it stops, every open question gets an answer. */
const ask = async (job) => { if (!port) await join(); return port ? send(job) : { error: 'NETWORK' }; };
const send = (job) => new Promise((yes) => { const id = ++next, t = setTimeout(() => done({ error: 'TIMEOUT' }), 60000), done = (a) => { clearTimeout(t); waiting.delete(id); rest(); yes(a); }; waiting.set(id, done); port.postMessage({ id, job }); });
const service = new Service({ dir: o.dir, pipeDir: o.pipeDir, roots: roots({ packaged: o.packaged }), ask, send: (event, data) => at.postMessage({ event, data }), ...o.options });
const ready = service.start().then(() => at.postMessage({ event: 'ready', data: {} }));
at.on('message', async ({ data, ports }) => {
  if (data.fetcher) { lost(); const p = ports[0]; p.on('message', (e) => waiting.get(e.data.id)?.(e.data.answer)); p.start(); if (join.done) join.done(p); else port = p; rest(); return; }
  if (data.lost) return lost();
  if (data.stop) { await ready.catch(() => {}); await service.stop(); at.postMessage({ event: 'stopped', data: {} }); return; }
  try { await ready; at.postMessage({ id: data.id, value: await service.call(data.name, data.args) }); } catch (e) { at.postMessage({ id: data.id, error: e.code || 'FAILED' }); }
});

// The separate process that contacts websites. It has no access to the library.
const { Fetcher } = require('./index'), f = new Fetcher(), at = /** @type {any} */ (process).parentPort;
at.on('message', (e) => { const p = e.ports[0]; p.on('message', async ({ data }) => p.postMessage({ id: data.id, answer: await f.ask(data.job) })); p.start(); });

// Real Chrome, Edge and Firefox with new, empty profiles: bookmarks are added, changed and deleted in the browser and have to arrive by themselves.
// It writes to the registry (for the connector), so it runs only on GitHub.
if (process.env.GITHUB_ACTIONS !== 'true') throw new Error('This test starts real browsers and changes the registry, so it runs only on GitHub.');
const { spawn } = require('node:child_process'), fs = require('node:fs'), net = require('node:net'), path = require('node:path');
const P = require('./profiles'), { roots } = require('../src/engine/paths'), { Service } = require('../src/engine/service'), native = require('../src/main/native'), bridge = require('./build-bridge')();
const root = P.root('bs-real-'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), left = [], fails = []; process.env.BOOKMARK_SAVER_TEST_ROOT = root;
const s = new Service({ dir: path.join(root, 'app'), pipeDir: root, roots: roots({ packaged: false }), ask: async () => ({ error: 'NETWORK' }), send: (e, d) => { if (e === 'joined') console.log(`joined by itself: ${d.names.join(' · ')}`); } }), call = (n, ...a) => s.call(n, a); // everything as in the finished app, no shortened waits
const until = async (what, fn, sec) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) { console.log(`ok   ${what} (${((Date.now() - t) / 1000).toFixed(1)} s)`); return v; } if (Date.now() - t > sec * 1000) throw new Error(`waited ${sec} s: ${what}`); await sleep(100); } };
const start = (exe, args, pipes) => { const p = spawn(exe, args, { stdio: pipes ? ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] : 'ignore' }); left.push(p); p.on('error', (e) => console.log(e.message)); return p; };
const source = async (key) => (await call('browsers')).find((b) => b.browser_key === key && b.folder), named = async (title, text = '') => (await call('list', { text: `${text} ${title}`.trim(), limit: 50 })).find((b) => b.title === title);

/** The same steps in every browser. "edit" does them inside the browser. */
async function steps(name, tag, edit, sec) {
  const a = `${tag}first`, b = `${tag}second`, u = `https://${tag}.example`;
  await edit.add(`${u}/1`, a); await until(`${name}: a new bookmark`, () => named(a), sec);
  await edit.rename(a, b); await until(`${name}: a new name`, () => named(b), sec);
  await edit.link(b, `${u}/2`); await until(`${name}: a new link`, async () => (await named(b))?.url === `${u}/2`, sec);
  await edit.remove(b); await until(`${name}: a deletion is marked`, () => named(b, 'is:removed'), sec);
}
async function chromium(name, key, exe, folder) {
  const helper = path.join(root, `helper-${key}`); P.put(path.join(helper, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Test helper', version: '1', permissions: ['bookmarks'] })); P.put(path.join(helper, 'page.html'), '<title>helper</title>');
  const p = start(exe, [`--user-data-dir=${folder}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check', 'about:blank'], true), [, , , to, from] = /** @type {any[]} */ (p.stdio), open = new Map(); let n = 0, rest = '';
  from.on('data', (d) => { const l = (rest + d).split('\0'); rest = l.pop(); for (const x of l) { const m = JSON.parse(x), w = open.get(m.id); if (w) { open.delete(m.id); m.error ? w[1](new Error(`${name}: ${m.error.message}`)) : w[0](m.result); } } }); to.on('error', () => {});
  const ask = (method, params = {}, sessionId) => new Promise((yes, no) => { const id = ++n; open.set(id, [yes, no]); setTimeout(() => open.delete(id) && no(new Error(`${name}: no answer to ${method}`)), 30000); to.write(JSON.stringify({ id, method, params, sessionId }) + '\0'); });
  console.log(`${name}: ${(await ask('Browser.getVersion')).product}`); const { id } = await ask('Extensions.loadUnpacked', { path: helper }), { targetId } = await ask('Target.createTarget', { url: `chrome-extension://${id}/page.html` }), { sessionId } = await ask('Target.attachToTarget', { targetId, flatten: true });
  const js = async (code) => { const r = await ask('Runtime.evaluate', { expression: `(async()=>{const at=async(t)=>(await chrome.bookmarks.search({title:t}))[0].id;${code}})()`, awaitPromise: true, returnByValue: true }, sessionId); if (r.exceptionDetails) throw new Error(`${name}: ${r.exceptionDetails.exception?.description}`); }; await until(`${name}: ready`, () => js('await chrome.bookmarks.getTree()').then(() => true, () => false), 20); const q = JSON.stringify;
  const edit = { add: (u, t) => js(`await chrome.bookmarks.create({url:${q(u)},title:${q(t)}})`), rename: (a, b) => js(`await chrome.bookmarks.update(await at(${q(a)}),{title:${q(b)}})`), link: (a, u) => js(`await chrome.bookmarks.update(await at(${q(a)}),{url:${q(u)}})`), remove: (a) => js(`await chrome.bookmarks.remove(await at(${q(a)}))`) };
  await edit.add(`https://${key}.example/keep`, `${key}keeps`); await call('wake'); const first = await until(`${name}: found and switched on by itself`, async () => { await call('wake'); const b = await source(key); return b?.enabled && b; }, 60);
  await until(`${name}: read, or it says that the connector is needed`, async () => { const b = await source(key); return b.n > 0 || b.status === 'connector'; }, 90);
  if ((await source(key)).status === 'connector') console.log(`NOTE ${name} encrypts its bookmark file already, so only the connector can be tested`); else await steps(`${name} without connector`, `${key}file`, edit, 30);
  const c = await ask('Extensions.loadUnpacked', { path: path.join(__dirname, '..', 'connector') }); if (!require('../src/engine/connector-ids.json').includes(c.id)) throw new Error(`the connector has another ID: ${c.id}`);
  await until(`${name}: the connector connects`, async () => { const b = await source(key); return b.connected && b.method === 'connector' && b.id === first.id; }, 90); await steps(`${name} with connector`, `${key}ext`, edit, 15);
  if (!(await named(`${key}keeps`)) || (await named(`${key}keeps`, 'is:removed'))) throw new Error(`${name}: moving to the connector lost a bookmark`);
}
async function firefox(name, exe) {
  const base = path.join(root, 'Roaming', 'Mozilla', 'Firefox'), dir = path.join(base, 'Profiles', 'real.default-release'); P.put(path.join(base, 'profiles.ini'), '[Profile0]\r\nName=default-release\r\nIsRelative=1\r\nPath=Profiles/real.default-release\r\n'); P.put(path.join(dir, 'user.js'), 'user_pref("marionette.port", 2828);user_pref("browser.shell.checkDefaultBrowser", false);user_pref("datareporting.policy.dataSubmissionEnabled", false);user_pref("app.update.enabled", false);');
  process.env.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = '1'; start(exe, ['-no-remote', '-profile', dir, '-marionette', '-remote-allow-system-access', 'about:blank']); // lets the test add bookmarks inside its own throwaway Firefox
  let c = null;
  await until(`${name}: ready`, () => new Promise((yes) => { const x = net.connect(2828, '127.0.0.1'); x.once('connect', () => { c = x; yes(true); }).once('error', () => yes(false)); }), 60); const open = new Map(); let buf = Buffer.alloc(0), n = 0; c.on('error', () => {});
  c.on('data', (d) => { buf = Buffer.concat([buf, d]); for (;;) { const i = buf.indexOf(':'); if (i < 0) return; const len = Number(buf.subarray(0, i)); if (buf.length < i + 1 + len) return; const m = JSON.parse(buf.toString('utf8', i + 1, i + 1 + len)); buf = buf.subarray(i + 1 + len); if (Array.isArray(m)) { const w = open.get(m[1]); open.delete(m[1]); m[2] ? w?.[1](new Error(`${name}: ${m[2].message}`)) : w?.[0](m[3]); } } });
  const ask = (cmd, o = {}) => new Promise((yes, no) => { const id = ++n, x = JSON.stringify([0, id, cmd, o]); open.set(id, [yes, no]); setTimeout(() => open.delete(id) && no(new Error(`${name}: no answer to ${cmd}`)), 30000); c.write(`${Buffer.byteLength(x)}:${x}`); });
  const v = await ask('WebDriver:NewSession'); console.log(`${name}: ${v.capabilities?.browserVersion}`); await ask('Marionette:SetContext', { value: 'chrome' });
  const js = (code, ...args) => ask('WebDriver:ExecuteAsyncScript', { script: `const [a,b,done]=arguments;(async()=>{const {PlacesUtils:P}=ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");const at=async(t)=>(await P.bookmarks.search({title:t}))[0].guid;${code}})().then(()=>done(null),(e)=>done(String(e)))`, args: [args[0], args[1] ?? null] }).then((r) => { if (r.value) throw new Error(`${name}: ${r.value}`); });
  await until(`${name}: found and switched on by itself`, async () => { await call('wake'); return (await source('firefox'))?.enabled; }, 60);
  await steps(name, 'fox', { add: (u, t) => js('await P.bookmarks.insert({parentGuid:P.bookmarks.unfiledGuid,url:a,title:b})', u, t), rename: (x, y) => js('await P.bookmarks.update({guid:await at(a),title:b})', x, y), link: (x, u) => js('await P.bookmarks.update({guid:await at(a),url:b})', x, u), remove: (x) => js('await P.bookmarks.remove(await at(a))', x) }, 100);
}
(async () => {
  await s.start(); await call('set', 'sync.auto', true); await native.register(root, bridge); const pf = process.env.ProgramFiles, x86 = process.env['ProgramFiles(x86)'];
  const jobs = { Chrome: () => chromium('Chrome', 'chrome', path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(root, 'Local', 'Google', 'Chrome', 'User Data')), Edge: () => chromium('Edge', 'edge', path.join(x86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(root, 'Local', 'Microsoft', 'Edge', 'User Data')), Firefox: () => firefox('Firefox', path.join(pf, 'Mozilla Firefox', 'firefox.exe')) };
  await Promise.all(Object.entries(jobs).map(async ([n, f]) => { try { await f(); console.log(`PASS ${n}`); } catch (e) { fails.push(n); console.log(`FAIL ${n}: ${e.stack}`); } }));
  if (fails.length) console.log(JSON.stringify(await call('browsers'), null, 1)); for (const p of left) p.kill(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log(e.stack); for (const p of left) p.kill(); process.exit(1); });

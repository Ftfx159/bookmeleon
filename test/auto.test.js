// Everything that has to happen without the user: changes, new browsers, lost watchers, failed reads, sleep.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const P = require('../tools/profiles'), { roots } = require('../src/engine/paths'), { Service } = require('../src/engine/service'), { notice } = require('../tools/notice'), { all } = require('../src/main/words');
const until = async (fn, what, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 25)); } assert.fail('Waited too long: ' + what); };
async function make(t, runner = {}) {
  const root = P.root(), made = P.full(root), told = [], s = new Service({ dir: path.join(root, 'app'), pipeDir: root, roots: roots({ packaged: false, env: { BOOKMELEON_TEST_ROOT: root } }), ask: async () => ({ error: 'NETWORK' }), send: (...a) => told.push(a), runner: { settle: 50, retry: [20, 20, 20], ...runner } });
  await s.start(); t.after(async () => { await s.stop(); made.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); });
  const call = (n, ...a) => s.call(n, a), chrome = path.join(root, 'Local', 'Google', 'Chrome', 'User Data'), find = async (p) => (await call('browsers')).find((b) => b.profile === p), titles = async () => (await call('list', { limit: 500 })).map((b) => b.title); return { root, s, told, call, chrome, find, titles };
}

test('a new name, link or folder and a deletion arrive without a click', async (t) => {
  const { call, chrome, find, titles } = await make(t), dir = path.join(chrome, 'Default'), l = P.some(6, 'c'); await call('browserSet', (await find('Asha')).id, { enabled: true }); assert.equal((await titles()).length, 6);
  l[0] = { ...l[0], name: 'A new name' }; P.saveChrome(dir, l); await until(async () => (await titles()).includes('A new name'), 'new name');
  l[1] = { ...l[1], url: 'https://moved.example/' }; P.saveChrome(dir, l); await until(async () => (await call('list', { text: 'moved.example' })).length === 1, 'new link'); assert.equal((await titles()).length, 6);
  l[2] = { ...l[2], folder: ['Recipes'] }; P.saveChrome(dir, l); await until(async () => (await call('list', { text: 'folder:recipes' })).length === 1, 'new folder');
  l.pop(); P.saveChrome(dir, l); await until(async () => (await call('list', { text: 'is:removed' })).length === 1, 'deletion');
});
test('new browsers and profiles join by themselves only when that is on, and switched-off ones stay off', async (t) => {
  const { root, call, chrome, find, told } = await make(t), add = (n, name) => { P.put(path.join(chrome, n, 'Preferences'), '{}'); P.saveChrome(path.join(chrome, n), P.some(2, n.replace(/\W/g, ''))); const f = path.join(chrome, 'Local State'), j = JSON.parse(fs.readFileSync(f, 'utf8')); j.profile.info_cache[n] = { name }; fs.writeFileSync(f, JSON.stringify(j)); };
  add('Profile 5', 'Before'); await call('wake'); assert.equal((await find('Before')).enabled, false, 'off until the user agrees'); assert.equal((await call('state')).total, 0);
  await call('set', 'sync.auto', true); add('Profile 6', 'After'); await call('wake'); await until(async () => (await call('state')).total === 2, 'the new profile'); assert.equal((await find('After')).enabled, true); assert.equal((await find('Before')).enabled, false); assert.equal((await find('Asha')).enabled, false);
  assert.deepEqual(told.filter(([e]) => e === 'joined').map(([, d]) => d.names), [['Google Chrome, After']]);
  P.saveChrome(path.join(chrome, 'Profile 6'), P.some(3, 'Profile6')); await until(async () => (await call('state')).total === 3, 'and it is watched');
  await call('browserSet', (await find('After')).id, { enabled: false }); await call('wake'); assert.equal((await find('After')).enabled, false, 'the user\'s choice stays');
  // Installed but never opened, then opened for the first time
  P.put(path.join(root, 'registry.json'), JSON.stringify([{ id: 'Brave', name: 'Brave', exe: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe' }])); await call('wake'); const brave = async () => (await call('browsers')).filter((b) => /Brave/.test(b.name)); assert.equal((await brave()).length, 1); assert.equal((await brave())[0].folder, false);
  P.chrome(path.join(root, 'Local', 'BraveSoftware', 'Brave-Browser', 'User Data'), { Default: { name: 'Me', items: P.some(2, 'br') } }); await call('wake'); const b = await brave(); assert.equal(b.length, 1, 'no empty second entry'); assert.equal(b[0].enabled, true); await until(async () => (await brave())[0].n === 2, 'Brave');
});
test('a lost watcher is replaced, and a missed change is still found', async (t) => {
  const { s, call, chrome, find } = await make(t, { check: 200 }), i = (await find('Asha')).id, n = async () => (await call('state')).total; await call('browserSet', i, { enabled: true }); const w = s.runner.watching.get(i); w.emit('error', new Error('lost')); assert.equal(s.runner.watching.has(i), false); await until(() => s.runner.watching.has(i), 'a new watcher');
  s.runner.watching.get(i).removeAllListeners('change'); P.saveChrome(path.join(chrome, 'Default'), P.some(9, 'c')); await until(async () => (await n()) === 9, 'found without a message from Windows');
});
test('Firefox: a change that Windows did not report does not wait for another round', async (t) => {
  const { s, call, root, find, titles } = await make(t, { check: 60000, firefoxGap: 2000 }), i = (await find('default-release')).id; await call('browserSet', i, { enabled: true }); await until(async () => (await titles()).includes('Fox one'), 'the first sync'); s.runner.watching.get(i).removeAllListeners('change');
  const db = new (require('node:sqlite').DatabaseSync)(path.join(root, 'Roaming', 'Mozilla', 'Firefox', 'Profiles', 'ab12.default-release', 'places.sqlite')); db.exec("UPDATE moz_bookmarks SET title='Fox renamed' WHERE title='Fox one'"); db.close(); s.runner.tick(); assert.ok((await titles()).includes('Fox one'), 'not more often than allowed'); await until(async () => (await titles()).includes('Fox renamed'), 'the change', 5000);
});
test('a file that cannot be read is tried again by itself', async (t) => {
  const { call, chrome, find } = await make(t, { check: 1200 }), i = (await find('Asha')).id, f = path.join(chrome, 'Default', 'Bookmarks'), good = P.some(8, 'c'); await call('browserSet', i, { enabled: true }); const real = fs.readFileSync; let blocked = true; fs.readFileSync = (p, ...a) => { if (blocked && String(p) === f) throw Object.assign(new Error('in use'), { code: 'EBUSY' }); return real(p, ...a); }; t.after(() => { fs.readFileSync = real; });
  P.saveChrome(path.join(chrome, 'Default'), good); await until(async () => (await find('Asha')).status === 'error', 'the failure is shown'); await call('find'); assert.equal((await find('Asha')).status, 'error', 'looking for browsers does not hide it'); blocked = false; await until(async () => (await call('state')).total === 8, 'the next try'); assert.equal((await find('Asha')).status, 'ready');
});
test('looking by itself stays silent when nothing is new', async (t) => { const { call, told } = await make(t); await call('wake'); told.length = 0; await call('wake'); assert.deepEqual(told.filter(([e]) => e === 'browsers'), []); });
test('the installer shows the same "Good to know" as the app, in every language', () => {
  const n = Number(/FACTS = (\d+)/.exec(fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'base.js'), 'utf8'))[1]);
  for (const code of Object.keys(all)) { const x = notice(code), list = Object.keys(all[code]).filter((k) => /^p\.\d+$/.test(k)); assert.equal(list.length, n, code); assert.ok(x.startsWith(all[code]['set.privacy'])); for (const k of list) assert.ok(x.includes(all[code][k]), `${code} ${k}`); assert.ok(x.includes('MIT License') && x.includes('SHA-256')); assert.ok(!/[^\r]\n/.test(x)); }
});

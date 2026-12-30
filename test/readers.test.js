const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const P = require('../tools/profiles'), { roots, guard } = require('../src/engine/paths'), { detect, parseReg } = require('../src/engine/detect'), T = require('../src/engine/time'), { link, looseKey } = require('../src/engine/link'), chromium = require('../src/engine/readers/chromium'), firefox = require('../src/engine/readers/firefox');
const made = (t) => { const r = P.root(), open = []; t.after(() => { open.forEach((d) => d.close()); fs.rmSync(r, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); }); return { r, open, R: roots({ packaged: false, env: { BOOKMARK_SAVER_TEST_ROOT: r } }) }; };

test('a development build refuses real folders', (t) => {
  assert.throws(() => roots({ packaged: false, env: {} }), /made-up/); assert.throws(() => roots({ packaged: false, env: { BOOKMARK_SAVER_TEST_ROOT: process.cwd() } }), /made-up/);
  const { r, R } = made(t); assert.throws(() => guard(R, process.env.LOCALAPPDATA || '/home')); assert.throws(() => guard(R, path.join(r, '..', 'other'))); assert.ok(guard(R, path.join(r, 'Local')));
  fs.symlinkSync(process.cwd(), path.join(r, 'Local', 'sneaky'), 'junction'); assert.throws(() => guard(R, path.join(r, 'Local', 'sneaky')));
});
test('A1 A2 finds every browser and profile, and no ordinary apps', async (t) => {
  const { r, R, open } = made(t); open.push(P.full(r)); const list = await detect(R), by = (n) => list.find((b) => b.name === n);
  assert.deepEqual(by('Google Chrome').profiles.map((p) => p.name).sort(), ['Asha', 'Work']); assert.deepEqual(by('Microsoft Edge').profiles.map((p) => p.name).sort(), ['Office', 'Personal']); assert.deepEqual(by('Mozilla Firefox').profiles.map((p) => p.name).sort(), ['default-release', 'study']);
  assert.equal(by('Nova Browser').profiles.length, 1); assert.equal(by('Nova Browser').engine, 'chromium'); assert.ok(!JSON.stringify(list).includes('EBWebView'));
  assert.deepEqual(by('Odd Browser').profiles, []); assert.ok(!list.some((b) => /tor/i.test(b.name)), 'Tor is never listed for reading'); assert.equal(list.length, 5);
});
test('reads the Windows browser list', () => {
  const out = parseReg('\r\nHKEY_LOCAL_MACHINE\\Software\\Clients\\StartMenuInternet\r\n    (Default)    REG_SZ    X\r\n\r\nHKEY_LOCAL_MACHINE\\Software\\Clients\\StartMenuInternet\\Google Chrome\r\n    (Default)    REG_SZ    Google Chrome\r\n\r\nHKEY_LOCAL_MACHINE\\Software\\Clients\\StartMenuInternet\\Google Chrome\\shell\\open\\command\r\n    (Default)    REG_SZ    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --x\r\n');
  assert.deepEqual(out, [{ id: 'Google Chrome', name: 'Google Chrome', exe: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' }]);
});
test('C2 browser clocks', () => {
  assert.equal(T.fromChromium('13350000000000000'), Date.UTC(2024, 0, 17, 21, 20)); assert.equal(T.fromChromium('0'), null); assert.equal(T.fromChromium('junk'), null); assert.equal(T.fromChromium('99999999999999999999999'), null);
  assert.equal(T.fromFirefox(1700000000000000n), 1700000000000); assert.equal(T.fromFirefox(null), null); assert.equal(T.fromSeconds('1700000000'), 1700000000000); assert.equal(T.fromChromium(P.chromeTime(P.T0)), P.T0);
});
test('same link or not', () => {
  const same = (a, b) => link(a).key === link(b).key;
  assert.ok(same('HTTPS://Example.com', 'https://example.com:443/')); for (const [a, b] of [['http://a.example/', 'https://a.example/'], ['https://a.example/x', 'https://a.example/x/'], ['https://a.example/#a', 'https://a.example/#b'], ['https://a.example/?a=1', 'https://a.example/'], ['https://a.example/X', 'https://a.example/x']]) assert.ok(!same(a, b), a);
  assert.equal(looseKey('http://www.a.example/x/?utm_source=q'), looseKey('https://a.example/x')); assert.equal(link('javascript:alert(1)').web, false); assert.equal(link('not a link'), null); assert.equal(link(''), null); assert.equal(link(null), null);
});
test('B3 B4 encrypted or out-of-date Chromium files', (t) => {
  const { r } = made(t), p = path.join(r, 'Local', 'x'); fs.mkdirSync(p); assert.equal(chromium.state(p), 'empty'); P.saveChrome(p, P.some(2)); assert.equal(chromium.state(p), 'ready');
  const enc = path.join(p, 'EncryptedBookmarks2'); fs.writeFileSync(enc, 'v20'); assert.equal(chromium.state(p), 'ready', 'both written together');
  const later = new Date(Date.now() + 11 * 60000); fs.utimesSync(enc, later, later); assert.equal(chromium.state(p), 'connector'); fs.utimesSync(enc, new Date(), new Date()); fs.rmSync(path.join(p, 'Bookmarks')); assert.equal(chromium.state(p), 'connector');
});
test('Chromium: folders, descriptions, both files, damaged files', (t) => {
  const { r } = made(t), p = path.join(r, 'Local', 'x'); fs.mkdirSync(p); P.saveChrome(p, [{ id: '1', url: 'https://a.example/', name: 'A', folder: ['One', 'Two'], description: 'Hello' }, { id: '2', url: 'https://b.example/', name: 'B', added: 0 }]); P.saveChrome(p, [{ id: '1', url: 'https://acc.example/', name: 'Account' }], 'AccountBookmarks');
  const { items } = chromium.read(p); assert.equal(items.length, 3); assert.equal(new Set(items.map((i) => i.nativeId)).size, 3); const a = items.find((i) => i.title === 'A'); assert.deepEqual(a.folder, ['Bookmarks bar', 'One', 'Two']); assert.equal(a.description, 'Hello'); assert.equal(a.modifiedAt, null); assert.equal(items.find((i) => i.title === 'B').addedAt, null);
  for (const bad of ['', '{', '[]', 'null', '{"roots":null}', '{"roots":5}']) assert.throws(() => chromium.parse(bad), undefined, bad);
  assert.deepEqual(chromium.parse('{"roots":{"other":{"type":"folder","children":[null,5,{"type":"url"},{"type":"folder"}]},"x":3}}'), []);
  const N = 3000, deep = '{"type":"folder","name":"f","children":['.repeat(N) + '{"type":"url","url":"https://d.example/","id":"1"}' + ']}'.repeat(N); assert.deepEqual(chromium.parse(`{"roots":{"other":${deep}}}`), [], 'absurdly deep folders are cut off, not a crash');
});
test('B9 Firefox: newest rows only in the WAL, tags, no history, no copy left', (t) => {
  const { r, open } = made(t), dir = path.join(r, 'Roaming', 'Mozilla', 'Firefox'), db = P.firefox(dir, 'a.default', [{ id: 11, url: 'https://f1.example/', name: 'Fox', description: 'From the page', tag: true, added: P.T0, modified: P.T0 + 9000 }]); open.push(db);
  const p = path.join(dir, 'Profiles', 'a.default'), temp = path.join(r, 'temp'); assert.ok(fs.statSync(path.join(p, 'places.sqlite-wal')).size > 0); const { items } = firefox.read(p, temp);
  assert.deepEqual(items, [{ nativeId: 'ff-11', url: 'https://f1.example/', title: 'Fox', folder: ['Bookmarks Toolbar', 'Reading'], position: 0, addedAt: P.T0, modifiedAt: P.T0 + 9000, description: 'From the page', tags: ['news'] }]); assert.deepEqual(fs.readdirSync(temp), []);
  fs.writeFileSync(path.join(r, 'bad.txt'), ''); const bad = path.join(r, 'Local', 'bad'); fs.mkdirSync(bad); fs.writeFileSync(path.join(bad, 'places.sqlite'), 'not a database at all'); assert.throws(() => firefox.read(bad, temp)); assert.deepEqual(fs.readdirSync(temp), [], 'deleted after an error too');
});

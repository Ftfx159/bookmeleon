// Makes made-up browser profiles for tests. Never touches a real browser folder.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { DatabaseSync } = require('node:sqlite');
const chromeTime = (ms) => String((BigInt(ms) + 11644473600000n) * 1000n);
const T0 = Date.UTC(2026, 0, 5, 10);
const put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
/** items: [{ id, url, name, folder?: string[], added?, description? }] */
function chromeJson(items) {
  const dir = (name) => ({ type: 'folder', name, children: [], date_added: chromeTime(T0), date_modified: chromeTime(T0), guid: `dir-${name}`, id: '1' }), bar = dir('Bookmarks bar'), other = dir('Other bookmarks');
  for (const i of items) { let d = bar; for (const f of i.folder || []) { let n = d.children.find((c) => c.type === 'folder' && c.name === f); if (!n) d.children.push(n = dir(f)); d = n; } d.children.push({ type: 'url', id: i.id, guid: `g-${i.id}`, name: i.name, url: i.url, date_added: i.added === 0 ? '0' : chromeTime(i.added ?? T0 + Number(i.id) * 60000), ...(i.description ? { meta_info: { Description: i.description } } : {}) }); }
  return JSON.stringify({ checksum: 'x', roots: { bookmark_bar: bar, other, synced: dir('Mobile bookmarks') }, version: 1 }, null, 3);
}
/** Save the way Chromium does: write beside it, then replace */
const saveChrome = (profile, items, file = 'Bookmarks') => { const f = path.join(profile, file); put(f + '.tmp', chromeJson(items)); fs.renameSync(f + '.tmp', f); };
const some = (n, tag = 's', from = 1) => Array.from({ length: n }, (_, k) => ({ id: String(from + k), url: `https://${tag}${from + k}.example/page`, name: `${tag} site ${from + k}`, folder: k % 3 ? ['Work'] : [] }));
function chrome(dir, profiles) {
  put(path.join(dir, 'Local State'), JSON.stringify({ profile: { info_cache: Object.fromEntries(Object.entries(profiles).map(([k, p]) => [k, { name: p.name }])) } }));
  for (const [k, p] of Object.entries(profiles)) { put(path.join(dir, k, 'Preferences'), '{}'); if (p.items) saveChrome(path.join(dir, k), p.items); }
}
/** Leaves the newest rows only in the -wal file, like a running Firefox. Returns the open database. */
function firefox(dir, profile, items, name = 'default') {
  const p = path.join(dir, 'Profiles', profile); fs.mkdirSync(p, { recursive: true });
  const n = fs.existsSync(path.join(dir, 'profiles.ini')) ? (fs.readFileSync(path.join(dir, 'profiles.ini'), 'utf8').match(/^\[Profile/gm) || []).length : 0;
  fs.appendFileSync(path.join(dir, 'profiles.ini'), `[Profile${n}]\r\nName=${name}\r\nIsRelative=1\r\nPath=Profiles/${profile}\r\n\r\n`);
  const db = new DatabaseSync(path.join(p, 'places.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;
    CREATE TABLE moz_places(id INTEGER PRIMARY KEY, url TEXT, title TEXT, description TEXT);
    CREATE TABLE moz_bookmarks(id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, position INTEGER, title TEXT, dateAdded INTEGER, lastModified INTEGER, guid TEXT);
    INSERT INTO moz_bookmarks VALUES (1,2,NULL,0,0,'',0,0,'root________'),(2,2,NULL,1,0,'menu',0,0,'menu________'),(3,2,NULL,1,1,'toolbar',0,0,'toolbar_____'),(4,2,NULL,1,2,'tags',0,0,'tags________'),(5,2,NULL,1,3,'unfiled',0,0,'unfiled_____'),(6,2,NULL,3,0,'Reading',0,0,'dirReading__'),(7,2,NULL,4,0,'news',0,0,'tagNews_____');
    INSERT INTO moz_places VALUES (900,'https://history-only.example/secret','visited, not saved',NULL),(901,'place:sort=8','smart',NULL); INSERT INTO moz_bookmarks VALUES (901,1,901,2,0,'Most visited',1,1,'smart_______');
    PRAGMA wal_checkpoint(TRUNCATE)`);
  db.add = (i) => { db.prepare('INSERT INTO moz_places VALUES (?,?,?,?)').run(i.id, i.url, i.name, i.description ?? null); db.prepare('INSERT INTO moz_bookmarks VALUES (?,1,?,?,0,?,?,?,?)').run(i.id * 10, i.id, i.parent ?? 6, i.name, BigInt(i.added ?? T0) * 1000n, BigInt(i.modified ?? T0 + 5000) * 1000n, `ff-${i.id}`); if (i.tag) db.prepare('INSERT INTO moz_bookmarks VALUES (?,1,?,7,0,NULL,1,1,?)').run(i.id * 10 + 1, i.id, `tg-${i.id}`); };
  items.forEach(db.add); return db;
}
function root(prefix = 'bs-test-') { const r = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix))); put(path.join(r, 'made-up-profiles.txt'), 'Made-up browser profiles for testing.'); for (const d of ['Local', 'Roaming', 'temp']) fs.mkdirSync(path.join(r, d)); return r; }
/** Three browsers with two profiles each, one unknown browser, one ordinary app that must be ignored, one unreadable browser */
function full(r) {
  const L = (...p) => path.join(r, 'Local', ...p), open = [];
  chrome(L('Google', 'Chrome', 'User Data'), { Default: { name: 'Asha', items: some(6, 'c') }, 'Profile 1': { name: 'Work', items: some(3, 'cw') }, 'Guest Profile': { name: 'Guest', items: [] } });
  chrome(L('Microsoft', 'Edge', 'User Data'), { Default: { name: 'Personal', items: some(4, 'e') }, 'Profile 2': { name: 'Office', items: some(2, 'eo') } });
  open.push(firefox(path.join(r, 'Roaming', 'Mozilla', 'Firefox'), 'ab12.default-release', [{ id: 11, url: 'https://f1.example/', name: 'Fox one', description: 'From the page', tag: true }], 'default-release'), firefox(path.join(r, 'Roaming', 'Mozilla', 'Firefox'), 'cd34.study', [{ id: 21, url: 'https://f2.example/', name: 'Fox two' }], 'study'));
  chrome(L('SomeMaker', 'Nova Browser', 'User Data'), { Default: { name: 'Me', items: some(2, 'n') } });
  chrome(L('SomeMaker', 'Chat App', 'EBWebView'), { Default: { name: 'x', items: some(1, 'bad') } });
  put(path.join(r, 'registry.json'), JSON.stringify([{ id: 'Google Chrome', name: 'Google Chrome', exe: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' }, { id: 'Odd', name: 'Odd Browser', exe: 'C:\\Odd\\odd.exe' }, { id: 'Tor', name: 'Tor Browser', exe: 'C:\\Tor Browser\\firefox.exe' }]));
  return { close: () => open.forEach((d) => d.close()), firefox: open };
}
module.exports = { root, full, chrome, firefox, saveChrome, chromeJson, chromeTime, some, put, T0 };

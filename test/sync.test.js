const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const P = require('../tools/profiles'), { roots } = require('../src/engine/paths'), { Db, STEPS } = require('../src/engine/db'), { sync, undo } = require('../src/engine/sync'), lib = require('../src/engine/library'), { search } = require('../src/engine/search'), { Runner } = require('../src/engine/runner'), { due } = require('../src/engine/schedule'), chromium = require('../src/engine/readers/chromium');
const items = (n, tag) => chromium.parse(P.chromeJson(P.some(n, tag))), fresh = (rule = 'keep', key = 'chrome') => { const db = new Db(':memory:'); return { db, s: source(db, key, rule) }; };
const source = (db, key, rule = 'keep') => Number(db.run(`INSERT INTO source(browser_key,browser_name,profile_key,method,enabled,removal_rule,engine) VALUES (?,?,'Default','file',1,?,'chromium')`, key, key, rule).lastInsertRowid);
const n = (db, sql) => Object.values(db.get(sql))[0], live = (db) => n(db, 'SELECT count(*) FROM bookmark WHERE trashed_at IS NULL'), at = (db, url) => db.get('SELECT * FROM bookmark WHERE url=?', url);

test('add, change, move, remove and come back', () => {
  const { db, s } = fresh(), a = items(5); assert.deepEqual([sync(db, s, a, { now: 1000 }).added, live(db)], [5, 5]); const again = sync(db, s, a, { now: 2000 }); assert.deepEqual([again.added, again.changed, again.removed], [0, 0, 0]); assert.equal(n(db, 'SELECT count(*) FROM sync_run'), 1, 'a sync with nothing new leaves no line');
  assert.equal(at(db, a[0].url).modified_at, null, 'C1 not recorded by the browser'); const b = a.map((x) => ({ ...x })); b[0].title = 'New name'; b[1].folder = ['Bookmarks bar', 'Moved'];
  assert.equal(sync(db, s, b, { now: 3000 }).changed, 2); const x = at(db, a[0].url); assert.deepEqual([x.title_browser, x.modified_at, x.modified_from], ['New name', 3000, 'noticed']); assert.equal(at(db, a[1].url).modified_at, null, 'moving is not a change of the bookmark');
  assert.equal(sync(db, s, b.slice(1), { now: 4000 }).removed, 1); assert.equal(live(db), 5, 'B7 kept'); assert.deepEqual(search(db, 'is:removed').items.map((i) => i.title), ['New name']); assert.equal(sync(db, s, b, { now: 5000 }).changed, 1); assert.equal(search(db, 'is:removed').total, 0);
});
test('B5 moving from file to connector: new IDs, no duplicates, nothing removed', () => {
  const { db, s } = fresh(), a = items(60); a.push({ ...a[3], nativeId: 'twin' }); sync(db, s, a); const before = n(db, 'SELECT count(*) FROM placement');
  const r = sync(db, s, a.map((x, i) => ({ ...x, nativeId: String(i + 1) })).reverse()); assert.deepEqual([r.added, r.changed, r.removed], [0, 0, 0]); assert.equal(n(db, 'SELECT count(*) FROM placement'), before); assert.equal(live(db), 60);
  const swapped = db.all('SELECT native_id, url_key FROM placement').map((p) => p.native_id); assert.ok(swapped.every((x) => /^\d+$/.test(x)));
});
test('B6 a sudden large loss stops and asks', () => {
  const { db, s } = fresh(), a = items(100); sync(db, s, a); const r = sync(db, s, a.slice(0, 70)); assert.deepEqual([r.result, r.wouldRemove], ['held', 30]); assert.equal(n(db, 'SELECT count(*) FROM placement WHERE removed_at IS NOT NULL'), 0); assert.equal(sync(db, s, []).result, 'held'); assert.equal(sync(db, s, a.slice(0, 70), { force: true }).removed, 30); assert.equal(sync(db, s, a.slice(0, 60)).removed, 10, 'a small loss goes through');
});
test('one link in two browsers is one bookmark', () => {
  const { db, s } = fresh(), s2 = source(db, 'edge'), a = items(3); sync(db, s, a, { now: 1 }); sync(db, s2, a.map((x) => ({ ...x, addedAt: x.addedAt - 5000 })), { now: 2 }); assert.equal(live(db), 3); assert.equal(at(db, a[0].url).added_at, a[0].addedAt - 5000, 'the earliest date wins'); sync(db, s, a.slice(1), { now: 3 }); assert.equal(search(db, 'is:removed').total, 0, 'still in the other browser'); assert.equal(lib.details(db, at(db, a[0].url).id).places.length, 2);
});
test('the user\'s words win over the browser\'s', () => {
  const { db, s } = fresh(), a = items(2); sync(db, s, a); const id = at(db, a[0].url).id; lib.edit(db, id, { title: 'Mine', notes: 'keep', tags: ['x', 'Y'] }); const b = a.map((x) => ({ ...x })); b[0].title = 'Theirs'; b[0].url = 'https://moved.example/'; sync(db, s, b); const d = lib.details(db, id); assert.deepEqual([d.title, d.title_browser, d.url, d.notes, d.tags], ['Mine', 'Theirs', 'https://moved.example/', 'keep', ['x', 'Y']]); assert.equal(live(db), 2);
});
test('B8 undo, and the next sync does not repeat it', () => {
  const { db, s } = fresh(), a = items(4), r1 = sync(db, s, a.slice(0, 3), { now: 1000 }), b = a.map((x) => ({ ...x })); b[0].title = 'Changed'; b[1].url = 'https://other.example/'; const r2 = sync(db, s, [b[0], b[1], b[3]], { now: 2000 }); assert.deepEqual([r2.added, r2.changed, r2.removed], [1, 2, 1]);
  assert.deepEqual(undo(db, r1.run), { ok: false, reason: 'later-changes' }); assert.equal(undo(db, r2.run, 3000).ok, true); assert.equal(undo(db, r2.run).ok, false);
  const ok = () => { assert.equal(live(db), 3); assert.equal(at(db, a[0].url).title_browser, a[0].title); assert.ok(at(db, a[1].url)); assert.ok(at(db, a[2].url)); assert.equal(at(db, a[3].url), undefined); assert.equal(search(db, 'is:removed').total, 0); assert.equal(search(db, 'Changed').total, 0); };
  ok(); const r3 = sync(db, s, [b[0], b[1], b[3]], { now: 4000 }); assert.deepEqual([r3.added, r3.changed, r3.removed], [0, 0, 0]); ok();
});
test('B8a deleted here stays deleted, unless saved again later', () => {
  const { db, s } = fresh(), a = items(3); sync(db, s, a); const id = at(db, a[0].url).id; lib.trash(db, [id], Date.now() - 31 * 86400000); sync(db, s, a); assert.equal(live(db), 2); lib.emptyOldTrash(db); assert.equal(at(db, a[0].url), undefined); sync(db, s, a); sync(db, s, a.map((x, i) => ({ ...x, nativeId: 'c' + i }))); assert.equal(live(db), 2); sync(db, s, [...a.slice(1), { ...a[0], nativeId: 'again', addedAt: Date.now() + 1000 }]); assert.equal(live(db), 3);
});
test('"also delete here" uses Trash and can be undone', () => { const { db, s } = fresh('delete'), a = items(3); sync(db, s, a, { now: 1000 }); const r = sync(db, s, a.slice(1), { now: 2000 }); assert.equal(live(db), 2); undo(db, r.run); assert.equal(live(db), 3); });
test('Firefox tags follow the browser, the user\'s own stay', () => { const { db, s } = fresh(), a = items(1); a[0].tags = ['one', 'two']; sync(db, s, a); const id = at(db, a[0].url).id; lib.edit(db, id, { tags: ['one', 'two', 'mine'] }); sync(db, s, [{ ...a[0], tags: ['two'] }]); assert.deepEqual(lib.details(db, id).tags, ['mine', 'two']); });
test('a failure half-way changes nothing', () => { const { db, s } = fresh(); assert.throws(() => sync(db, s, [...items(3), { nativeId: 'x', url: 'https://z.example/', title: Symbol('bad') }])); assert.equal(live(db), 0); assert.equal(n(db, 'SELECT count(*) FROM sync_run'), 0); });
test('G3 a failed upgrade leaves the old data, a newer library is refused', (t) => {
  const r = P.root(); t.after(() => fs.rmSync(r, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })); const f = path.join(r, 'lib.db'), db = new Db(f); lib.add(db, { url: 'https://keep.example/' }); db.close();
  assert.throws(() => new Db(f, [...STEPS, 'CREATE TABLE extra(a); INSERT INTO nowhere VALUES (1)'])); const back = new Db(f); assert.equal(live(back), 1); assert.equal(back.get("SELECT count(*) n FROM sqlite_master WHERE name='extra'").n, 0); assert.ok(back.check()); back.close(); assert.ok(fs.existsSync(`${f}.before-v${STEPS.length + 1}`));
  const up = new Db(f, [...STEPS, 'CREATE TABLE extra(a)']); up.close(); assert.throws(() => new Db(f), { code: 'NEWER' });
});
test('B11 schedules catch up once after sleep', () => { const d = (h, m = 0, day = 10) => new Date(2026, 2, day, h, m).getTime(); assert.ok(due('daily:09:00', d(9, 0, 9), d(11))); assert.ok(!due('daily:09:00', d(11), d(12))); assert.ok(!due('daily:09:00', d(9, 1, 9), d(8))); assert.ok(due('every:3', d(6), d(9))); assert.ok(!due('every:3', d(7), d(9))); assert.ok(!due('manual', null, d(9))); assert.ok(due('daily:09:00', null, d(1))); });

const hash = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const f = path.join(e.parentPath, e.name); return `${path.relative(dir, f)} ${fs.statSync(f).mtimeMs} ${crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')}`; }).sort().join('\n');
const until = async (fn, what, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return; await new Promise((r) => setTimeout(r, 25)); } assert.fail('Waited too long: ' + what); };
test('live: browsers stay off until chosen, changes arrive, files are never changed', async (t) => {
  const r = P.root(), f = P.full(r), db = new Db(':memory:'), R = roots({ packaged: false, env: { BOOKMARK_SAVER_TEST_ROOT: r } }), run = new Runner({ db, roots: R, temp: path.join(r, 'temp'), settle: 150, retry: [50, 100, 200], firefoxGap: 300 });
  t.after(async () => { await run.stop(); f.close(); db.close(); fs.rmSync(r, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); });
  await run.find(); assert.equal(n(db, 'SELECT count(*) FROM source WHERE enabled=1'), 0); const id = (b, p) => db.get('SELECT id FROM source WHERE browser_name=? AND profile_name=?', b, p).id, c = id('Google Chrome', 'Asha'), fx = id('Mozilla Firefox', 'study');
  const before = hash(path.join(r, 'Local')), beforeF = hash(path.join(r, 'Roaming')); const reads = [], real = fs.readFileSync; fs.readFileSync = (p, ...a) => { reads.push(String(p)); return real(p, ...a); }; t.after(() => { fs.readFileSync = real; });
  db.run('UPDATE source SET enabled=1 WHERE id IN (?,?)', c, fx); run.start(); await until(() => live(db) === 7, 'first sync'); fs.readFileSync = real; assert.ok(!reads.some((p) => /Edge|Profile 1/.test(p)), 'A3 switched-off browsers are not opened');
  assert.equal(hash(path.join(r, 'Local')), before, 'B10'); assert.equal(hash(path.join(r, 'Roaming')), beforeF, 'B10 Firefox');
  const prof = path.join(r, 'Local', 'Google', 'Chrome', 'User Data', 'Default'); P.saveChrome(prof, P.some(7, 'c')); await until(() => at(db, 'https://c7.example/page'), 'new Chrome bookmark'); f.firefox[1].add({ id: 22, url: 'https://f3.example/', name: 'Fox three' }); await until(() => at(db, 'https://f3.example/'), 'new Firefox bookmark');
  // B2 half-written file, then a good one
  fs.writeFileSync(path.join(prof, 'Bookmarks'), '{"roots": {'); setTimeout(() => P.saveChrome(prof, P.some(8, 'c')), 350); await until(() => at(db, 'https://c8.example/page'), 'recovery after a half-written file'); assert.equal(n(db, 'SELECT count(*) FROM placement WHERE removed_at IS NOT NULL'), 0);
  // B3 Chrome encrypts its file
  fs.writeFileSync(path.join(prof, 'EncryptedBookmarks2'), 'v20'); fs.rmSync(path.join(prof, 'Bookmarks')); await until(() => db.get('SELECT status s FROM source WHERE id=?', c).s === 'connector', 'connector needed'); assert.equal(live(db), 10); assert.equal(search(db, 'is:removed').total, 0);
});

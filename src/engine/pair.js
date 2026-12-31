// Keeps two or more PCs the same through a folder the user chose (a cloud folder, a network folder, a USB stick).
// Every PC writes only its own file and reads the others'. For each part of a bookmark, the latest change wins.
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), zlib = require('node:zlib'), crypto = require('node:crypto'), { promisify } = require('node:util'), { link, hash } = require('./link'), lib = require('./library'), notes = require('./notes');
const NAME = /^bookmark-saver-([0-9a-f-]{36})\.sync$/, BIG = 64 * 1048576, BIGGER = 256 * 1048576, MOST = 200000, DAY = 86400000, gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip), rest = () => new Promise((r) => setImmediate(r));
// t name, d description, n notes, f favorite, g tags, c collections, r reminder, x in Trash
const EMPTY = { t: '', d: '', n: '', f: 0, g: [], c: [], r: 0, x: 0 }, KEYS = Object.keys(EMPTY), same = (a, b) => (Array.isArray(a) ? a.length === b.length && a.every((v, i) => v === b[i]) : a === b);
/** @type {Record<string, (v: any) => any>} */
const CHECK = { t: (v) => text(v, 1000), d: (v) => text(v, 4000), n: (v) => text(v, 20000), f: (v) => (v ? 1 : 0), x: (v) => (v ? 1 : 0), r: (v) => (time(v) ? v : 0), g: (v) => words(v), c: (v) => words(v) };
const text = (v, max) => (typeof v === 'string' ? lib.clean(v, max) : ''), time = (v) => Number.isSafeInteger(v) && v >= 0 && v < 1e14, words = (v) => (Array.isArray(v) ? [...new Set(v.slice(0, 200).map((x) => text(x, 100)).filter(Boolean))].sort() : []);
const at = (rec, k) => rec[k]?.[1] ?? 0, val = (rec, k) => rec[k]?.[0] ?? EMPTY[k], newest = (rec) => Math.max(0, ...KEYS.map((k) => at(rec, k)));
/** One part of a bookmark on two PCs. Every PC comes to the same answer, whatever the order. */
function choose(k, [a, x], [b, y]) {
  if (x !== y) return x > y ? [a, x] : [b, y]; if (same(a, b)) return [a, x];
  if (Array.isArray(a)) return [words([...a, ...b]), x]; if (k === 'x') return [0, x]; if (typeof a === 'number') return [Math.max(a, b), x]; if (a.includes(b)) return [a, x]; if (b.includes(a)) return [b, x]; const l = [a, b].sort(); return [k === 'n' ? text(l.join('\n\n'), 20000) : l[1], x];
}
/** Whatever is in a file of another PC, only well-formed parts come through */
async function read(raw, now) {
  const o = JSON.parse(raw); if (o?.app !== 'bookmark-saver' || o.v !== 1 || !Array.isArray(o.items) || !Array.isArray(o.notes) || !Array.isArray(o.gone) || [o.items, o.notes, o.gone].some((l) => l.length > MOST)) throw new Error('not a sync file');
  const when = (v) => (time(v) ? Math.min(v, now) : 0), items = [], marks = [], gone = [];
  let n = 0; for (const i of o.items) { if (++n % 1000 === 0) await rest(); const l = i && typeof i === 'object' ? link(typeof i.u === 'string' ? i.u : '') : null; if (!l) continue; const rec = {}; for (const k of KEYS) if (Array.isArray(i.p?.[k])) rec[k] = [CHECK[k](i.p[k][0]), when(i.p[k][1])]; items.push({ l, key: hash(l.key), title: text(i.t, 1000), description: text(i.d, 4000), added: time(i.a) && i.a > 0 ? Math.min(i.a, now) : null, rec }); }
  for (const n of o.notes) if (n && typeof n === 'object' && /^[0-9a-f-]{36}$/.test(n.i) && /^[0-9a-f]{40}$/.test(n.b) && typeof n.q === 'string' && notes.tidy(n.q) && [n.k, n.s].every((v) => Number.isSafeInteger(v) && v >= 0 && v < 1e7)) marks.push({ uid: n.i, book: n.b, quote: notes.tidy(n.q), block: n.k, start: n.s, comment: text(n.c, 5000) || null, made_at: when(n.m), changed_at: when(n.e) });
  for (const g of o.gone) if (Array.isArray(g) && /^(b:[0-9a-f]{40}|n:[0-9a-f-]{36})$/.test(g[0]) && time(g[1])) gone.push([g[0], when(g[1])]);
  return { name: text(o.name, 100), at: when(o.at), items, marks, gone };
}
class Pair {
  constructor({ db, dir, own, tell = (..._) => {}, now = Date.now, name = os.hostname() }) { Object.assign(this, { db, dir, own, tell, now, name }); this.known = new Map(); this.devices = new Map(); this.changes = -1; this.scanned = 0; this.sum = ''; this.last = 0; /** @type {string | null} */ this.error = null; }
  /** @type {any} */ db; dir; own; tell; now; name; /** @type {Map<string, number>} */ books = new Map(); /** @type {any} */ running;
  /** This PC's number. It is not in the library, so a backup opened on another PC does not take it along. */
  device() { try { const id = JSON.parse(fs.readFileSync(this.own, 'utf8')).id; if (/^[0-9a-f-]{36}$/.test(id)) return id; } catch {} const id = crypto.randomUUID(); fs.writeFileSync(this.own, JSON.stringify({ id })); return id; }
  state() { return { dir: this.dir(), last: this.last || null, error: this.error, devices: [...this.devices.values()] }; }
  round(force = false) { if (!this.dir()) return Promise.resolve(false); return (this.running ||= this.#round(force).then(() => { this.error = null; this.last = this.now(); return true; }, (e) => { this.error = e.code === 'ENOENT' ? 'FOLDER' : 'FAILED'; this.changes = -1; return false; }).finally(() => { this.running = null; this.tell('pair', this.state()); })); }
  /** Asked for by the user: a round that is already running may have missed the newest file */
  async now1() { await this.running; return this.round(true); }
  async #round(force) {
    const dir = this.dir(), me = this.device(), count = () => this.db.get('SELECT total_changes() n').n; await fsp.access(dir);
    const others = await this.#others(dir, me, force), dirty = force || (count() !== this.changes && this.now() - this.scanned > 120000); if (!others.length && !dirty) return; // nothing new here or there
    await this.scan(); let n = 0; for (const o of others) n += await this.#take(o); if (n) this.tell('words', {});
    this.db.run('DELETE FROM pair WHERE gone IS NOT NULL AND gone<?', this.now() - 366 * DAY); await this.#write(dir, me); this.changes = count(); this.scanned = this.now();
  }
  async #others(dir, me, force) {
    const out = [], seen = new Set(); for (const f of await fsp.readdir(dir)) { const id = NAME.exec(f)?.[1]; if (!id || id === me) continue; seen.add(id); const file = path.join(dir, f);
      try { const s = await fsp.stat(file), sign = `${s.mtimeMs}|${s.size}`; if (!force && this.known.get(id) === sign) continue; if (!s.isFile() || s.size > BIG) throw new Error('too big'); const o = await read((await gunzip(await fsp.readFile(file), { maxOutputLength: BIGGER })).toString('utf8'), this.now()); out.push({ ...o, done: () => { this.known.set(id, sign); this.devices.set(id, { name: o.name, at: o.at, bad: false }); } }); } catch { this.devices.set(id, { name: this.devices.get(id)?.name || '', at: this.devices.get(id)?.at || null, bad: true }); } } // half copied by the cloud program: it is tried again
    for (const id of this.devices.keys()) if (!seen.has(id)) { this.devices.delete(id); this.known.delete(id); } return out;
  }

  /** All bookmarks in small parts, so that the app stays quick meanwhile */
  async *#parts() { let last = 0; for (;;) { const end = this.db.get('SELECT max(id) m FROM (SELECT id FROM bookmark WHERE id>? ORDER BY id LIMIT 1000)', last).m; if (end === null) return; yield this.#now(last + 1, end); last = end; await rest(); } }
  /** What this PC has now, for one bookmark or a part of them */
  #now(from, to = from) {
    const { db } = this, one = ' AND b.id BETWEEN ? AND ?', a = [from, to], tags = new Map(), groups = new Map(), put = (m, r) => { if (!m.has(r.id)) m.set(r.id, []); m.get(r.id).push(r.name); };
    for (const r of db.all(`SELECT x.bookmark_id id, t.name FROM bookmark_tag x JOIN tag t ON t.id=x.tag_id JOIN bookmark b ON b.id=x.bookmark_id WHERE 1${one}`, ...a)) put(tags, r); for (const r of db.all(`SELECT x.bookmark_id id, c.name FROM collection_item x JOIN collection c ON c.id=x.collection_id JOIN bookmark b ON b.id=x.bookmark_id WHERE c.query IS NULL${one}`, ...a)) put(groups, r);
    return db.all(`SELECT b.id, b.url, b.url_key, b.added_at, b.title_user, b.desc_user, b.notes, b.favourite, b.trashed_at, r.due_at, ${lib.TITLE} title, ${lib.DESC} description FROM bookmark b LEFT JOIN reminder r ON r.bookmark_id=b.id WHERE 1${one}`, ...a)
      .map((b) => ({ id: b.id, url: b.url, key: hash(b.url_key), title: b.title, description: b.description, added: b.added_at, v: { t: b.title_user || '', d: b.desc_user || '', n: b.notes || '', f: b.favourite, g: words(tags.get(b.id) || []), c: words(groups.get(b.id) || []), r: b.due_at || 0, x: b.trashed_at ? 1 : 0 } }));
  }
  #get(k) { const r = this.db.get('SELECT data, gone FROM pair WHERE k=?', k); return r && { rec: r.data ? JSON.parse(r.data) : null, gone: r.gone }; }
  #set(k, rec) { this.db.run('INSERT INTO pair(k,data,gone) VALUES (?,?,NULL) ON CONFLICT(k) DO UPDATE SET data=excluded.data, gone=NULL', k, JSON.stringify(rec)); }
  /** Notes when each part was changed on this PC, by comparing with what it was last time */
  #stamp(b, old, fresh) {
    const t = this.now(), rec = old?.rec ? { ...old.rec } : {}; let changed = !old?.rec;
    for (const k of KEYS) { const v = b.v[k]; if (old?.rec) { if (!same(v, val(rec, k))) { rec[k] = [v, Math.max(t, at(rec, k) + 1)]; changed = true; } } else if (fresh) rec[k] = [v, t]; else if (!same(v, EMPTY[k])) rec[k] = [v, k === 'x' ? 0 : 1]; }
    if (old?.gone) rec.x = [b.v.x, Math.max(t, old.gone + 1)]; if (changed) this.#set('b:' + b.key, rec); return rec;
  }
  async scan() {
    const { db } = this, fresh = Boolean(db.get(`SELECT 1 FROM setting WHERE key='pair.fresh'`)), have = new Map(db.all(`SELECT k, data, gone FROM pair`).map((r) => [r.k, r])), t = this.now(); await rest();
    for await (const part of this.#parts()) db.tx(() => { for (const b of part) { const r = have.get('b:' + b.key); this.#stamp(b, r && { rec: r.data ? JSON.parse(r.data) : null, gone: r.gone }, fresh); have.delete('b:' + b.key); } });
    db.tx(() => {
      for (const n of db.all('SELECT n.uid, b.url_key FROM note n JOIN bookmark b ON b.id=n.bookmark_id')) { const k = 'n:' + n.uid, r = have.get(k); if (!r || r.gone || r.data !== JSON.stringify(hash(n.url_key))) db.run('INSERT OR REPLACE INTO pair VALUES (?,?,NULL)', k, JSON.stringify(hash(n.url_key))); have.delete(k); }
      for (const [k, r] of have) { if (r.gone) continue; if (k.startsWith('b:')) db.run('UPDATE pair SET data=NULL, gone=? WHERE k=?', Math.max(t, newest(JSON.parse(r.data)) + 1), k); else if (have.has('b:' + JSON.parse(r.data))) db.run('DELETE FROM pair WHERE k=?', k); else db.run('UPDATE pair SET data=NULL, gone=? WHERE k=?', t, k); } // the notes of a deleted bookmark go with it, without a word
      db.run(`DELETE FROM setting WHERE key='pair.fresh'`);
    });
  }

  /** Brings in what another PC has. Returns how many bookmarks changed here. */
  async #take(o) {
    const { db } = this; let n = 0;
    for (let i = 0; i < o.items.length; i += 500) { db.tx(() => { for (const r of o.items.slice(i, i + 500)) if (this.#one(r)) n++; }); await rest(); }
    this.books = new Map(db.all('SELECT id, url_key FROM bookmark').map((b) => [hash(b.url_key), b.id]));
    for (let i = 0; i < o.gone.length; i += 2000) { db.tx(() => { for (const [k, t] of o.gone.slice(i, i + 2000)) if (k.startsWith('n:') ? this.#noteGone(k, t) : this.#gone(k, t)) n++; }); await rest(); }
    for (let i = 0; i < o.marks.length; i += 500) { db.tx(() => { for (const m of o.marks.slice(i, i + 500)) if (this.#note(m)) n++; }); await rest(); } o.done(); return n;
  }
  #local(key) { const row = this.db.get('SELECT id FROM bookmark WHERE url_key=?', key); return row ? this.#now(row.id)[0] : null; }
  #one(r) {
    const { db } = this, k = 'b:' + r.key; if (db.get('SELECT 1 FROM hidden WHERE hash=?', r.key)) return false; let b = this.#local(r.l.key); const old = this.#get(k);
    if (!b) { if (val(r.rec, 'x') || (old?.gone && newest(r.rec) <= old.gone)) return false; const id = lib.insert(db, r.l, { title_browser: r.title || null, desc_browser: r.description || null, added_at: r.added ?? this.now() }); this.#set(k, {}); this.#apply(id, k, {}, r.rec); return true; }
    const mine = this.#stamp(b, old, false); if (KEYS.every((f) => at(mine, f) === at(r.rec, f) && same(val(mine, f), val(r.rec, f)))) return false; return this.#apply(b.id, k, mine, r.rec);
  }
  #apply(id, k, mine, theirs) {
    const { db } = this, rec = {}, /** @type {any} */ set = {}; let moved = false; for (const f of KEYS) { const [v, t] = choose(f, [val(mine, f), at(mine, f)], [val(theirs, f), at(theirs, f)]); if (t || !same(v, EMPTY[f])) rec[f] = [v, t]; if (!same(v, val(mine, f))) set[f] = v; if (t !== at(mine, f)) moved = true; }
    const put = (c, v) => db.run(`UPDATE bookmark SET ${c}=? WHERE id=?`, v, id); if ('t' in set) put('title_user', set.t || null); if ('d' in set) put('desc_user', set.d || null); if ('n' in set) put('notes', set.n || null); if ('f' in set) put('favourite', set.f); if ('x' in set) put('trashed_at', set.x ? this.now() : null);
    if ('r' in set) { db.run('DELETE FROM reminder WHERE bookmark_id=?', id); if (set.r) db.run('INSERT INTO reminder VALUES (?,?,?)', id, set.r, set.r <= this.now() ? this.now() : null); }
    if ('g' in set) { lib.dropTags(db, id, val(mine, 'g').filter((x) => !set.g.includes(x))); lib.addTags(db, id, set.g); }
    if ('c' in set) { db.run('DELETE FROM collection_item WHERE bookmark_id=? AND collection_id IN (SELECT id FROM collection WHERE query IS NULL)', id); for (const name of set.c) { const c = db.get('SELECT id FROM collection WHERE name=? AND query IS NULL', name)?.id ?? Number(db.run('INSERT INTO collection(name) VALUES (?)', name).lastInsertRowid); db.run('INSERT OR IGNORE INTO collection_item(collection_id,bookmark_id) VALUES (?,?)', c, id); } }
    const any = Object.keys(set).length > 0; if (any || moved) { // the words as they are now, so that small differences (a tag in other letters) do not count as a change here
      lib.reindex(db, id); const real = this.#now(id)[0].v; for (const f of KEYS) if (!same(real[f], val(rec, f))) rec[f] = [real[f], at(rec, f)]; this.#set(k, rec); } else if (!Object.keys(mine).length) lib.reindex(db, id); return any;
  }
  /** Deleted for good on another PC: here it goes to Trash first */
  #gone(k, t) {
    const old = this.#get(k), id = this.books.get(k.slice(2)); if (!id || !old?.rec || t <= newest(old.rec) || (this.db.get('SELECT added_at a FROM bookmark WHERE id=?', id)?.a ?? 0) > t) return false;
    this.#set(k, { ...old.rec, x: [1, t] }); if (val(old.rec, 'x')) return false; lib.trash(this.db, [id], this.now()); return true;
  }
  #noteGone(k, t) { const n = this.db.get('SELECT id, changed_at c FROM note WHERE uid=?', k.slice(2)); if (!n || t <= n.c) return false; notes.drop(this.db, n.id); this.db.run('INSERT OR REPLACE INTO pair VALUES (?,NULL,?)', k, t); return true; }
  #note(m) {
    const { db } = this, k = 'n:' + m.uid, old = db.get('SELECT id, bookmark_id b, changed_at c FROM note WHERE uid=?', m.uid); if (old) { if (m.changed_at <= old.c) return false; const to = this.books.get(m.book) ?? old.b; db.run('UPDATE note SET comment=?, changed_at=?, bookmark_id=? WHERE id=?', m.comment, m.changed_at, to, old.id); for (const b of new Set([old.b, to])) lib.reindex(db, b); return true; }
    const g = this.#get(k), b = this.books.get(m.book); if (!b || (g?.gone && g.gone >= m.changed_at)) return false; try { notes.add(db, b, m); } catch { return false; } db.run('INSERT OR REPLACE INTO pair VALUES (?,?,NULL)', k, JSON.stringify(m.book)); return true;
  }

  async #write(dir, me) {
    const { db } = this, recs = new Map(db.all(`SELECT k, data, gone FROM pair`).map((r) => [r.k, r])), p = (k) => { const r = recs.get(k); return r?.data ? JSON.parse(r.data) : {}; };
    const items = []; for await (const part of this.#parts()) items.push(part.map((b) => JSON.stringify({ u: b.url, t: b.title, d: b.description, a: b.added, p: p('b:' + b.key) })).join());
    const marks = db.all('SELECT n.*, b.url_key FROM note n JOIN bookmark b ON b.id=n.bookmark_id ORDER BY n.id').map((n) => ({ i: n.uid, b: hash(n.url_key), q: n.quote, k: n.block, s: n.start, c: n.comment, m: n.made_at, e: n.changed_at })), gone = [...recs.values()].filter((r) => r.gone).map((r) => [r.k, r.gone]);
    const all = `{"items":[${items.join()}],"notes":${JSON.stringify(marks)},"gone":${JSON.stringify(gone)}}`, sum = crypto.createHash('sha256').update(all).digest('hex'), file = path.join(dir, `bookmark-saver-${me}.sync`); if (sum === this.sum && fs.existsSync(file)) return; await rest();
    const tmp = file + '.tmp'; await fsp.writeFile(tmp, await gzip(`{"app":"bookmark-saver","v":1,"name":${JSON.stringify(this.name)},"at":${this.now()},${all.slice(1)}`));
    for (let i = 0; ; i++) try { await fsp.rename(tmp, file); break; } catch (e) { if (i >= 5) { await fsp.rm(tmp, { force: true }); throw e; } await new Promise((r) => setTimeout(r, 200)); } this.sum = sum; // a cloud program may hold the file for a moment
  }
  /** Sync is switched off here: take this PC's own file out of the folder, and nothing else */
  async leave() { const dir = this.dir(); await this.running; if (dir) await fsp.rm(path.join(dir, `bookmark-saver-${this.device()}.sync`), { force: true }).catch(() => {}); this.sum = ''; this.changes = -1; this.known.clear(); this.devices.clear(); this.last = 0; this.error = null; }
}
module.exports = { Pair, choose, read, NAME };

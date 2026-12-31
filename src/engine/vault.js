// The private collection. Its bookmarks are taken out of the library and kept only in encrypted form.
// A random key encrypts the bookmarks (AES-256-GCM). That key is itself encrypted with one made from the password (scrypt).
const crypto = require('node:crypto'), zlib = require('node:zlib'), { promisify } = require('node:util'), { link, hash } = require('./link'), lib = require('./library'), { shadows } = require('./repair'), pages = require('./pages'), notes = require('./notes');
const COST = 2 ** 17, SHORTEST = 8, scrypt = /** @type {any} */ (promisify(crypto.scrypt)), fail = (code) => { throw Object.assign(new Error(code), { code }); };
const seal = (key, data, about) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from(about)); return Buffer.concat([iv, c.update(data), c.final(), c.getAuthTag()]); };
const unseal = (key, box, about) => { const b = Buffer.from(box), d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 }); d.setAAD(Buffer.from(about)); d.setAuthTag(b.subarray(-16)); return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]); };
const fromPassword = (password, salt, cost) => scrypt(password.normalize('NFKC'), salt, 32, { N: cost, r: 8, p: 1, maxmem: 256 * cost * 8 });
const good = (p) => (typeof p === 'string' && [...p].length >= SHORTEST && p.length <= 1000 ? p : fail('SHORT'));

class Vault {
  /** @type {Buffer | null} */ #key = null; /** @type {any} */ timer = null; /** @type {any} */ busy = null;
  constructor({ db, minutes = () => 5, tell = (..._) => {}, cost = COST }) { this.db = db; this.minutes = minutes; this.tell = tell; this.cost = cost; }
  /** @type {any} */ db; minutes; tell; cost;
  get open() { return Boolean(this.#key); }
  state() { return { exists: Boolean(this.db.get('SELECT 1 FROM vault')), open: this.open, n: this.open ? this.db.get('SELECT count(*) n FROM secret').n : null }; }
  /** Every use starts the waiting time again */
  touch() { clearTimeout(this.timer); if (this.#key) { this.timer = setTimeout(() => this.lock(), this.minutes() * 60000); this.timer.unref?.(); } }
  lock() { clearTimeout(this.timer); if (!this.#key) return; this.#key.fill(0); this.#key = null; this.tell('vault', { open: false }); }
  #need() { if (!this.#key) fail('LOCKED'); this.touch(); return this.#key; }
  /** Only one password at a time: making the key from it takes a third of a second and 128 MB on purpose */
  async #alone(fn) { while (this.busy) await this.busy; const p = this.busy = fn().finally(() => { this.busy = null; }); return p; }
  async #wrap(password, key) { const salt = crypto.randomBytes(16), k = await fromPassword(password, salt, this.cost); this.db.run('INSERT OR REPLACE INTO vault(id,salt,cost,key) VALUES (1,?,?,?)', salt, this.cost, seal(k, key, 'key')); k.fill(0); }
  async #unwrap(password) { const v = this.db.get('SELECT * FROM vault'); if (!v) fail('INPUT'); if (typeof password !== 'string' || password.length > 1000 || v.cost > 2 ** 20) fail('PASSWORD'); const k = await fromPassword(password, v.salt, v.cost); try { return unseal(k, v.key, 'key'); } catch { return fail('PASSWORD'); } finally { k.fill(0); } }
  make(password) { good(password); return this.#alone(async () => { if (this.db.get('SELECT 1 FROM vault')) fail('INPUT'); const key = crypto.randomBytes(32); await this.#wrap(password, key); this.#key = key; this.touch(); }); }
  unlock(password) { return this.#alone(async () => { this.#key = await this.#unwrap(password); this.touch(); }); }
  change(old, password) { good(password); return this.#alone(async () => { const key = await this.#unwrap(old); await this.#wrap(password, key); this.#key = key; this.touch(); }); }
  /** For a forgotten password: everything in it is lost */
  forget() { this.lock(); this.db.tx(() => { for (const t of ['secret', 'vault', 'hidden']) this.db.run(`DELETE FROM ${t}`); }); }

  #read(r) { return JSON.parse(unseal(this.#need(), r.data, r.uid + ':data').toString('utf8')); }
  #row(id) { return this.db.get('SELECT * FROM secret WHERE id=?', id) || fail('INPUT'); }
  #write(id, uid, data) { this.db.run('UPDATE secret SET data=? WHERE id=?', seal(this.#need(), JSON.stringify(data), uid + ':data'), id); }
  list() { this.#need(); return this.db.all('SELECT id, uid, data, copy IS NOT NULL copy FROM secret ORDER BY id DESC').map((r) => { const { url, title, description, notes: text, tags, added_at } = this.#read(r); return { id: r.id, url, title, description, notes: text, tags, added_at, host: link(url)?.host || null, saved: Boolean(r.copy) }; }); }
  linkOf(id) { const l = link(this.#read(this.#row(id)).url); return l?.web ? l.key : null; }
  read(id) { const r = this.#row(id), d = this.#read(r); if (!r.copy) return null; const c = JSON.parse(zlib.inflateRawSync(unseal(this.#need(), r.copy, r.uid + ':copy'), { maxOutputLength: 8 * 1048576 }).toString('utf8')); return { url: d.url, title: d.title, host: link(d.url)?.host, notes: d.marks, ...c }; }
  edit(id, f) { const r = this.#row(id), d = this.#read(r); if ('title' in f) d.title = lib.clean(f.title, 1000) || d.title; if ('notes' in f) d.notes = lib.clean(f.notes, 20000); this.#write(id, r.uid, d); }
  has(key) { return Boolean(this.db.get('SELECT 1 FROM secret WHERE hash=?', hash(key))); }
  #store(d, copy) {
    const uid = crypto.randomUUID(), key = this.#need(), h = hash(link(d.url).key); this.db.run('INSERT INTO secret(uid,hash,data,copy) VALUES (?,?,?,?)', uid, h, seal(key, JSON.stringify(d), uid + ':data'), copy ? seal(key, zlib.deflateRawSync(JSON.stringify(copy)), uid + ':copy') : null); this.db.run('INSERT OR IGNORE INTO hidden VALUES (?)', h);
  }
  add({ url, title }) { this.#need(); const l = link(url); if (!l) fail('BAD_LINK'); if (this.has(l.key)) return false; const old = this.db.get('SELECT id FROM bookmark WHERE url_key=?', l.key); if (old) { this.put([old.id]); return true; } this.db.tx(() => this.#store({ url: l.url, title: lib.clean(title, 1000) || l.host || l.url, description: '', notes: '', tags: [], favourite: 0, added_at: Date.now(), marks: [] }, null)); return true; }
  /** Takes bookmarks out of the library. Nothing readable about them stays in its files. */
  put(ids, now = Date.now()) {
    this.#need(); let n = 0; const hosts = new Set(); this.db.tx(() => { for (const id of ids) {
      const b = lib.details(this.db, id); if (!b) continue; const copy = pages.read(this.db, b.uid), key = link(b.url).key; hosts.add(b.host); const { keys, others } = shadows(this.db, id);
      if (!this.has(key)) this.#store({ url: b.url, title: b.title, description: b.description, notes: b.notes || '', tags: b.tags, favourite: b.favourite, added_at: b.added_at, marks: notes.of(this.db, id) }, copy);
      for (const m of this.db.all('SELECT uid FROM note WHERE bookmark_id=?', id)) this.db.run('DELETE FROM pair WHERE k=?', 'n:' + m.uid); this.db.run('UPDATE pair SET data=NULL, gone=? WHERE k=?', now, 'b:' + hash(key));
      const text = JSON.stringify(b.url).slice(1, -1); this.db.run('DELETE FROM sync_change WHERE bookmark_id=? OR instr(before_json,?) OR instr(after_json,?)', id, text, text); lib.purge(this.db, [id], now); this.db.run('DELETE FROM ignored WHERE url_key=?', key); n++;
      for (const i of others) { const o = this.db.get('SELECT url_key k FROM bookmark WHERE id=?', i); if (o) keys.push(o.k); lib.purge(this.db, [i], now); this.db.run('DELETE FROM sync_change WHERE bookmark_id=?', i); }
      for (const k of new Set(keys)) if (k !== key) { this.db.run('INSERT OR IGNORE INTO hidden VALUES (?)', hash(k)); this.db.run('DELETE FROM ignored WHERE url_key=?', k); this.db.run('UPDATE pair SET data=NULL, gone=? WHERE k=?', now, 'b:' + hash(k)); const other = JSON.stringify(k).slice(1, -1); this.db.run('DELETE FROM sync_change WHERE instr(before_json,?) OR instr(after_json,?)', other, other); }
    }
    for (const h of hosts) if (h && !this.db.get('SELECT 1 FROM bookmark WHERE host=?', h)) this.db.run('DELETE FROM pages.icon WHERE host=?', h); this.db.run('DELETE FROM tag WHERE id NOT IN (SELECT tag_id FROM bookmark_tag)'); }); if (n) this.shred(); return n;
  }
  /** Deleted words can stay in unused parts of a database file. This writes the files again without them. */
  shred() { const { db } = this; for (const [t, f] of [['fts_words', 'fts_words'], ['fts_parts', 'fts_parts'], ['pages.fts_copy', 'fts_copy']]) db.raw.exec(`INSERT INTO ${t}(${f}) VALUES('optimize')`); if (db.file === ':memory:') return; db.cache.clear(); db.raw.exec('VACUUM main; VACUUM pages; PRAGMA main.wal_checkpoint(TRUNCATE); PRAGMA pages.wal_checkpoint(TRUNCATE)'); }
  /** Back into the library, readable again */
  take(ids) {
    this.#need(); this.db.tx(() => { for (const id of ids) {
      const r = this.#row(id), d = this.#read(r), copy = this.read(id); this.db.run('DELETE FROM hidden WHERE hash=?', hash(link(d.url).key)); this.db.run('DELETE FROM secret WHERE id=?', id);
      const b = lib.add(this.db, { url: d.url, title: d.title, description: d.description, notes: d.notes, tags: d.tags }, d.added_at ?? Date.now()); if (b.existed) { lib.addTags(this.db, b.id, d.tags); if (d.notes) this.db.run('UPDATE bookmark SET notes=COALESCE(notes || char(10) || char(10), ?) || ? WHERE id=?', '', d.notes, b.id); lib.reindex(this.db, b.id); } if (d.favourite) this.db.run('UPDATE bookmark SET favourite=1 WHERE id=?', b.id); for (const m of d.marks || []) notes.add(this.db, b.id, m); const uid = this.db.get('SELECT uid FROM bookmark WHERE id=?', b.id).uid; if (copy && !pages.read(this.db, uid)) pages.save(this.db, uid, copy, copy.saved_at);
    } }); return ids.length;
  }
  /** Its place in "hidden" stays, so a browser that still has the link does not bring it back in the open */
  remove(ids) { this.#need(); this.db.tx(() => { for (const id of ids) this.db.run('DELETE FROM secret WHERE id=?', id); }); return ids.length; }
}
module.exports = { Vault, COST };

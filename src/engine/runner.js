// Keeps chosen browsers up to date: watches their folders, waits for a save to finish, reads, compares.
const fs = require('node:fs'), { guard } = require('./paths'), { detect } = require('./detect'), { sync } = require('./sync'), { due } = require('./schedule');
const READERS = { chromium: require('./readers/chromium'), firefox: require('./readers/firefox') };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const print = (dir, files) => files.map((f) => { try { const s = fs.statSync(`${dir}/${f}`); return `${s.size}:${s.mtimeMs}`; } catch { return '-'; } }).join('|');

class Runner {
  /** @type {any} */ db; /** @type {any} */ roots; temp; tell; settle; retry; check; firefoxGap; auto; timer; stopped = false; again = new Set();
  constructor({ db, roots, temp, tell = (..._) => {}, settle = 1000, retry = [1000, 3000, 10000], check = 60000, firefoxGap = 60000, auto = () => false }) {
    Object.assign(this, { db, roots, temp, tell, settle, retry, check, firefoxGap, auto }); this.watching = new Map(); this.working = new Map(); this.last = new Map(); this.soon = new Map();
  }
  /** Look for browsers. New ones stay off, unless the user chose to have new browsers added automatically. */
  async find(extra) {
    const list = await detect(this.roots, extra), auto = this.auto(), known = new Set(this.db.all('SELECT browser_key b, profile_key p FROM source').map((s) => JSON.stringify([s.b, s.p]))), fresh = [];
    this.db.tx(() => { for (const b of list) for (const p of b.profiles.length ? b.profiles : [{ key: '', name: null, path: null, state: 'manual' }]) this.db.run(`INSERT INTO source(browser_key,browser_name,profile_key,profile_name,path,exe,method,engine,status) VALUES (?,?,?,?,?,?,'file',?,?)
      ON CONFLICT(browser_key,profile_key) DO UPDATE SET browser_name=excluded.browser_name, profile_name=excluded.profile_name, path=excluded.path, exe=COALESCE(excluded.exe,source.exe), status=CASE WHEN source.method='connector' OR source.status IN ('held','error') THEN source.status ELSE excluded.status END`, b.key, b.name, p.key, p.name, p.path, b.exe || null, b.engine, p.state);
      for (const b of list) if (b.profiles.length) {
        this.db.run("DELETE FROM source WHERE browser_key=? AND profile_key='' AND NOT EXISTS (SELECT 1 FROM placement p WHERE p.source_id=source.id) AND NOT EXISTS (SELECT 1 FROM sync_run r WHERE r.source_id=source.id)", b.key); // it was installed but never opened, now it has a profile
        for (const p of b.profiles) if (auto && !known.has(JSON.stringify([b.key, p.key]))) { const { id } = this.db.get('SELECT id FROM source WHERE browser_key=? AND profile_key=?', b.key, p.key); this.db.run('UPDATE source SET enabled=1 WHERE id=?', id); fresh.push({ id, name: p.name ? `${b.name}, ${p.name}` : b.name }); }
      }
    });
    if (fresh.length) { this.refresh(); this.tell('joined', { names: fresh.map((f) => f.name) }); for (const f of fresh) this.run(f.id).catch(() => {}); }
    return list;
  }
  /** One sync of one browser profile. Two never run at the same time. */
  run(id, o = {}) {
    if (this.working.has(id)) { if (o.trigger !== 'manual') this.again.add(id); return this.working.get(id); }
    const p = this.#run(id, o).finally(() => { this.working.delete(id); if (this.again.delete(id)) this.later(id); });
    this.working.set(id, p); return p;
  }
  async #run(id, { trigger = 'auto', force = false } = {}) {
    const s = this.db.get('SELECT * FROM source WHERE id=?', id), r = s && READERS[s.engine];
    if (!s || !s.enabled || !r || !s.path || s.method !== 'file') return { result: 'off' };
    guard(this.roots, s.path); const known = this.db.get('SELECT count(*) n FROM placement WHERE source_id=? AND removed_at IS NULL', id).n; let error;
    for (const pause of [0, ...this.retry]) {
      if (pause) await wait(pause);
      try {
        this.last.set(id, { print: print(s.path, r.files), at: Date.now() });
        const got = r.read(s.path, this.temp);
        if (got.state === 'connector' || (got.state === 'empty' && known)) return this.#status(s, 'connector'); // hidden or gone: keep everything, mark nothing as removed
        const out = sync(this.db, id, got.items, { trigger, force }); this.tell('synced', { source: id, ...out }); return out;
      } catch (e) { error = e; }
    }
    this.last.delete(id); // the next round tries again, even if the file stays the same
    this.db.run('UPDATE source SET last_error=? WHERE id=?', String(error.code || error.name), id); return this.#status(s, 'error');
  }
  #status(s, status) { if (s.status !== status) { this.db.run('UPDATE source SET status=? WHERE id=?', status, s.id); this.tell('status', { source: s.id, status }); } return { result: status }; }
  /** After a change on disk: wait until the browser has finished saving */
  later(id) {
    const s = this.db.get('SELECT * FROM source WHERE id=?', id); if (!s || !READERS[s.engine] || !s.path) return;
    clearTimeout(this.soon.get(id)); const files = READERS[s.engine].files, seen = print(s.path, files), gap = s.engine === 'firefox' ? Math.max(0, (this.last.get(id)?.at || 0) + this.firefoxGap - Date.now()) : 0;
    this.soon.set(id, setTimeout(() => { this.soon.delete(id); if (this.stopped) return; const now = print(s.path, files); if (now === this.last.get(id)?.print) return; if (now !== seen && !gap) this.later(id); else this.run(id).catch(() => {}); }, Math.max(this.settle, gap)));
  }
  start() {
    this.stopped = false; this.timer = setInterval(() => this.tick(), this.check); this.tick();
  }
  /** Every minute and after sleep: watch again what got lost, and compare the files in case Windows did not report a change */
  tick() {
    if (this.stopped) return; this.refresh(); for (const s of this.db.all('SELECT * FROM source WHERE enabled=1')) { if (s.schedule === 'realtime') this.look(s); else if (due(s.schedule, s.last_ok_at)) this.run(s.id).catch(() => {}); }
  }
  look(s) {
    const r = READERS[s.engine], last = this.last.get(s.id); if (!r || !s.path || s.method !== 'file' || this.soon.has(s.id) || print(s.path, r.files) === last?.print) return;
    if (last && Date.now() - last.at < (s.engine === 'firefox' ? this.firefoxGap : this.check) - 1000) this.later(s.id); // too early: come back as soon as it is allowed, not a whole round later
    else this.run(s.id).catch(() => {});
  }
  /** Watch exactly the profiles that are on and in real time. Switched-off browsers are not touched. */
  refresh() {
    const want = new Map(this.db.all(`SELECT * FROM source WHERE enabled=1 AND schedule='realtime' AND method='file' AND path IS NOT NULL`).map((s) => [s.id, s]));
    for (const [id, w] of this.watching) if (!want.has(id)) { w.close(); this.watching.delete(id); }
    for (const [id, s] of want) if (!this.watching.has(id) && READERS[s.engine]) try {
      const files = new Set(READERS[s.engine].files), w = fs.watch(guard(this.roots, s.path), (_, f) => { if (!f || files.has(String(f)) || /^(Account)?Bookmarks/.test(String(f))) this.later(id); });
      w.on('error', () => { w.close(); this.watching.delete(id); }); this.watching.set(id, w);
    } catch {}
  }
  async stop() { this.stopped = true; clearInterval(this.timer); for (const t of this.soon.values()) clearTimeout(t); this.soon.clear(); for (const w of this.watching.values()) w.close(); this.watching.clear(); await Promise.allSettled(this.working.values()); }
}
module.exports = { Runner };

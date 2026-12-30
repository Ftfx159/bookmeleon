// Receives bookmark trees from our browser connector. Everything that arrives is checked before use.
const net = require('node:net'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { link } = require('./link'), { ok } = require('./time'), { sync } = require('./sync');
const IDS = require('./connector-ids.json'), MAX = 16 * 1048576, MAX_ITEMS = 500000;
/** @type {[RegExp, string][]} */
const BRANDS = [[/^Microsoft Edge$/, 'edge'], [/^Brave$/, 'brave'], [/^Vivaldi$/, 'vivaldi'], [/^Opera GX$/, 'opera-gx'], [/^Opera$/, 'opera'], [/^Google Chrome$/, 'chrome'], [/^Chromium$/, 'chromium']];
const str = (v, max) => (typeof v === 'string' && v.length <= max ? v : null);
const frame = (o) => { const b = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(4); h.writeUInt32LE(b.length); return Buffer.concat([h, b]); };

/** One checked bookmark, or null */
function item(i) {
  if (!i || typeof i !== 'object') return null; const id = str(i.id, 100), url = str(i.url, 65536), title = str(i.title, 20000); if (!id || !url || title === null || !Array.isArray(i.folder) || i.folder.length > 200) return null;
  return { nativeId: `x:${id}`, url, title, folder: i.folder.map((f) => String(f).slice(0, 2000)), position: Number.isSafeInteger(i.position) ? i.position : 0, addedAt: ok(typeof i.added === 'number' ? Math.floor(i.added) : NaN), modifiedAt: null, description: null, tags: [] };
}
/** Which browser profile is this? The one that already has mostly the same links. */
function owner(db, install, brands, items) {
  const known = db.get('SELECT value FROM setting WHERE key=?', `connector:${install}`); if (known) { const s = db.get('SELECT * FROM source WHERE id=?', Number(known.value)); if (s) return s; }
  const key = BRANDS.find(([re]) => brands.some((b) => re.test(b)))?.[1], all = db.all(`SELECT * FROM source WHERE engine='chromium' AND method='file' AND path IS NOT NULL`).filter((s) => !key || s.browser_key === key || (key === 'chrome' && s.browser_key.startsWith('chrome')) || (key === 'edge' && s.browser_key.startsWith('edge')) || (key === 'chromium' && s.browser_key.startsWith('folder:')));
  const have = new Set(items.map((i) => link(i.url)?.key)); let best = null, score = 0;
  for (const s of all) { const p = db.all('SELECT DISTINCT url_key k FROM placement WHERE source_id=? AND removed_at IS NULL', s.id); if (!p.length) continue; const same = p.filter((x) => have.has(x.k)).length / Math.max(p.length, have.size); if (same > score) { best = s; score = same; } }
  if (score < 0.6) best = all.length === 1 && !db.get('SELECT 1 FROM placement WHERE source_id=?', all[0].id) ? all[0] : null;
  let id = best?.id; if (!id) id = Number(db.run(`INSERT INTO source(browser_key,browser_name,profile_key,profile_name,method,engine,enabled) VALUES (?,?,?,NULL,'connector','chromium',1)`, key || 'other', brands.find((b) => !/not.?a.?brand|^chromium$/i.test(b)) || 'Browser', `connector:${install}`).lastInsertRowid);
  db.run(`UPDATE source SET method='connector', enabled=1 WHERE id=?`, id); db.run('INSERT OR REPLACE INTO setting VALUES (?,?)', `connector:${install}`, String(id)); return { ...db.get('SELECT * FROM source WHERE id=?', id), handover: true };
}
class Connector {
  /** @type {net.Server | null} */ server = null; open = new Set();
  constructor({ db, dir, ids = IDS, tell = (..._) => {} }) { this.db = db; this.dir = dir; this.ids = ids; this.tell = tell; }
  async start() {
    this.pipe = `bookmark-saver-${crypto.randomBytes(16).toString('hex')}`; this.secret = crypto.randomBytes(32).toString('hex');
    this.server = net.createServer((s) => this.#session(s)); this.server.maxConnections = 50;
    await new Promise((yes, no) => { this.server.once('error', no).listen(`\\\\.\\pipe\\${this.pipe}`, () => yes(0)); });
    const f = path.join(this.dir, 'bridge.json'); fs.writeFileSync(f + '.tmp', JSON.stringify({ pipe: this.pipe, secret: this.secret })); fs.renameSync(f + '.tmp', f);
  }
  #session(s) {
    this.open.add(s); let buf = [], size = 0, need = -1, stage = 'open', install = '', brands = [], tree = null, source = null;
    const end = () => s.destroy(), hello = setTimeout(end, 10000);
    s.on('error', () => {}); s.on('close', () => { clearTimeout(hello); this.open.delete(s); if (source) this.tell('connector', { source, on: false }); });
    const take = (m) => {
      if (stage === 'open') { const a = Buffer.from(String(m.secret)), b = Buffer.from(this.secret); if (m.t !== 'open' || a.length !== b.length || !crypto.timingSafeEqual(a, b) || !this.ids.some((i) => m.origin === `chrome-extension://${i}/`)) return end(); stage = 'hello'; return; }
      if (stage === 'hello') { if (m.t !== 'hello' || m.v !== 1 || !/^[0-9a-f-]{36}$/.test(m.id)) return end(); clearTimeout(hello); install = m.id; brands = (Array.isArray(m.brands) ? m.brands : []).slice(0, 10).map((b) => String(b).slice(0, 100)); stage = 'ready'; s.write(frame({ t: 'send' })); return; }
      if (m.t === 'start') { if (!Number.isSafeInteger(m.count) || m.count < 0 || m.count > MAX_ITEMS) return end(); tree = { run: m.run, count: m.count, items: [] }; }
      else if (m.t === 'items') { if (!tree || m.run !== tree.run || !Array.isArray(m.items) || tree.items.length + m.items.length > tree.count) return end(); tree.items.push(...m.items); }
      else if (m.t === 'end') { const t = tree; tree = null; if (!t || m.run !== t.run || t.items.length !== t.count) return end(); source = this.#save(install, brands, t.items); }
      else end();
    };
    s.on('data', (d) => {
      buf.push(d); size += d.length;
      try { for (;;) { if (size < 4) return; if (buf.length > 1 && (need < 0 || size >= need)) buf = [Buffer.concat(buf)]; if (need < 0) { need = buf[0].readUInt32LE(0) + 4; if (need > MAX || need < 6) return end(); } if (size < need) return; const all = buf.length > 1 ? Buffer.concat(buf) : buf[0], msg = JSON.parse(all.toString('utf8', 4, need)), rest = all.subarray(need); buf = rest.length ? [rest] : []; size = rest.length; need = -1; if (!msg || typeof msg !== 'object') return end(); take(msg); if (s.destroyed) return; } } catch { end(); }
    });
  }
  #save(install, brands, raw) {
    const items = raw.map(item).filter(Boolean), s = owner(this.db, install, brands, items); if (!s.enabled) return s.id;
    const out = sync(this.db, s.id, items, { handover: Boolean(s.handover) }); this.tell('synced', { source: s.id, ...out }); return s.id;
  }
  /** Ask every connected browser for its bookmarks now */
  ask() { for (const s of this.open) s.write(frame({ t: 'send' })); }
  async stop() { for (const s of this.open) s.destroy(); await new Promise((r) => (this.server ? this.server.close(r) : r(0))); fs.rmSync(path.join(this.dir, 'bridge.json'), { force: true }); }
}
module.exports = { Connector, owner, item };

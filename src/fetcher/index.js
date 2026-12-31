// One question in, one plain answer out. It knows nothing about the user's library.
const { get } = require('./get'), { rules, allowed } = require('./robots'), { read } = require('./page'), { readFeed } = require('./feed');
const DAY = 86400000;
/** Only simple picture formats, recognised by their first bytes and never by what the website says */
const picture = (b) => (b.length < 16 ? null : b.readUInt32BE(0) === 0x89504e47 ? 'image/png' : b.readUInt32BE(0) === 0x00000100 ? 'image/x-icon' : b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b.toString('latin1', 0, 4) === 'GIF8' ? 'image/gif' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : null);
class Fetcher {
  constructor({ resolve, time } = /** @type {any} */ ({})) { this.o = { resolve, time }; this.robots = new Map(); }
  async #may(u, allow) {
    let r = this.robots.get(u.origin);
    if (!r || r.until < Date.now()) {
      if (this.robots.size > 2000) this.robots.clear(); let list = [], until = Date.now() + DAY, closed = '';
      try { const a = await get(new URL('/robots.txt', u).href, { ...this.o, allow, types: /./ }); if (a.status === 200) list = rules(a.body); else if (a.status >= 500 || a.status === 429) { closed = a.status === 429 || a.status === 503 ? 'BUSY' : 'SERVER'; until = Date.now() + 3600000; } } catch (e) { if (e.code === 'PRIVATE') throw e; if (!['TYPE', 'BIG', 'REDIRECTS'].includes(e.code)) { closed = !e.code || e.code === 'ENOTFOUND' ? 'NETWORK' : e.code; until = Date.now() + 60000; } }
      this.robots.set(u.origin, r = { list, until, closed });
    }
    if (r.closed) throw Object.assign(new Error(r.closed), { code: r.closed }); if (!allowed(r.list, u.pathname + u.search)) throw Object.assign(new Error('ROBOTS'), { code: 'ROBOTS' });
  }
  /** @param {{ kind: string, url: string, etag?: string, modified?: string, allow?: string[], robots?: boolean }} job */
  async ask({ kind, url, etag, modified, allow, robots = true }) {
    try {
      if (kind === 'icon') { const r = /** @type {any} */ (await get(url, { ...this.o, allow, raw: 200000, types: /^\s*(image\/|application\/octet-stream)/i, visit: robots ? (u) => this.#may(u, allow) : undefined })), type = r.bytes && picture(r.bytes); return type ? { status: r.status, icon: { type, data: r.bytes.toString('base64') } } : { error: 'TYPE' }; }
      const r = await get(url, { ...this.o, etag, modified, allow, body: kind !== 'status', visit: robots ? (u) => this.#may(u, allow) : undefined }), out = { status: r.status, etag: r.etag, modified: r.modified, retryAfter: r.retryAfter, to: r.to };
      if (r.status !== 200 || kind === 'status') return out;
      if (kind === 'feed') { const feed = readFeed(r.body); return feed ? { ...out, feed } : { error: 'NOT_FEED' }; }
      return { ...out, page: read(r.body, r.url) };
    } catch (e) { return { error: e.code || 'NETWORK' }; }
  }
}
module.exports = { Fetcher };

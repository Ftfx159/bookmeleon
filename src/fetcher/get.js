// Downloads one page, carefully: public addresses only, size and time limits, no cookies, no referrer.
const http = require('node:http'), https = require('node:https'), dns = require('node:dns/promises'), net = require('node:net'), zlib = require('node:zlib');
const AGENT = `BookmarkSaver/${require('../../package.json').version}`, MAX = 5 * 1048576, HOPS = 5, TIME = 20000;
const bad4 = new net.BlockList(), public6 = new net.BlockList(), bad6 = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) bad4.addSubnet(String(a), Number(n), 'ipv4');
public6.addSubnet('2000::', 3, 'ipv6'); for (const [a, n] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) bad6.addSubnet(String(a), Number(n), 'ipv6');
/** The IPv4 address hidden in an IPv6 one (mapped, or translated by the network) */
function inside(ip) {
  const u = new URL(`http://[${ip}]/`).hostname.slice(1, -1), m = /^(?:::ffff:|64:ff9b::)(?:([0-9a-f]{1,4}):)?([0-9a-f]{1,4})$/.exec(u); if (!m) return null;
  const n = parseInt(m[1] || '0', 16) * 65536 + parseInt(m[2], 16); return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}
function isPublic(ip) {
  const v = net.isIP(ip); if (v === 4) return !bad4.check(ip, 'ipv4'); if (v !== 6 || ip.includes('%')) return false;
  const four = inside(ip); return four ? !bad4.check(four, 'ipv4') : public6.check(ip, 'ipv6') && !bad6.check(ip, 'ipv6');
}
const fail = (code) => Object.assign(new Error(code), { code });
const retryAfter = (v, now = Date.now()) => { if (!v) return null; const ms = /^\d+$/.test(v) ? Number(v) * 1000 : Date.parse(v) - now; return Number.isFinite(ms) && ms > 0 ? Math.min(ms, 7 * 86400000) : null; };
/** @param {{ etag?: string|null, modified?: string|null, allow?: string[], body?: boolean, time?: number, resolve?: Function, types?: RegExp, raw?: number, visit?: (u: URL) => Promise<void> }} [o] */
async function get(raw, o = {}) {
  const signal = AbortSignal.timeout(o.time ?? TIME); let u = new URL(raw), to = null, fixed = true; // "to": where the page moved for good
  for (let hop = 0; ; hop++) {
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw fail('SCHEME'); if (u.username || u.password) { u.username = ''; u.password = ''; }
    const name = u.hostname.replace(/^\[|\]$/g, ''), mine = (o.allow || []).includes(u.host.toLowerCase());
    let list; if (net.isIP(name)) list = [{ address: name, family: net.isIP(name) }]; else try { list = await (o.resolve || dns.lookup)(name, { all: true }); } catch (e) { throw fail(e.code === 'ENOTFOUND' ? 'ENOTFOUND' : 'DNS'); }
    if (!list.length) throw fail('ENOTFOUND'); if (!mine && !list.every((a) => isPublic(a.address))) throw fail('PRIVATE');
    if (o.visit) await o.visit(u);
    const r = await once(u, list, signal, o);
    if ([301, 302, 303, 307, 308].includes(r.status) && r.location) { if (hop >= HOPS) throw fail('REDIRECTS'); try { u = new URL(r.location, u); } catch { throw fail('REDIRECTS'); } fixed &&= r.status === 301 || r.status === 308; if (fixed) to = u.href; continue; }
    return { ...r, url: u.href, to };
  }
}
/** Connects to exactly the addresses that were checked, so a second name lookup cannot change them */
function once(u, list, signal, o) {
  return new Promise((yes, no) => {
    const lookup = (_, opt, cb) => (opt.all ? cb(null, list) : cb(null, list[0].address, list[0].family));
    const headers = { 'user-agent': AGENT, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.1', 'accept-encoding': 'gzip, br, deflate', ...(o.etag ? { 'if-none-match': o.etag } : {}), ...(o.modified ? { 'if-modified-since': o.modified } : {}) };
    const stop = (e) => no(e?.code && /^[A-Z_]+$/.test(e.code) && e.code !== 'ABORT_ERR' ? fail(e.code) : fail(signal.aborted ? 'TIMEOUT' : 'NETWORK'));
    const req = (u.protocol === 'https:' ? https : http).request(u, { agent: false, headers, lookup, signal }, (res) => {
      const h = res.headers, type = String(h['content-type'] || ''), out = { status: res.statusCode, location: h.location, etag: h.etag || null, modified: h['last-modified'] || null, retryAfter: retryAfter(h['retry-after']), type, body: /** @type {string|null} */ (null) };
      const done = () => { res.destroy(); yes(out); };
      if (res.statusCode !== 200 || o.body === false) return done();
      if (!(o.types || /^\s*(text\/(html|xml|plain)|application\/([\w.+-]*\+)?xml|application\/xhtml)/i).test(type || 'text/html')) return res.destroy(), no(fail('TYPE'));
      const enc = String(h['content-encoding'] || '').toLowerCase(), un = enc === 'gzip' || enc === 'x-gzip' ? zlib.createGunzip() : enc === 'br' ? zlib.createBrotliDecompress() : enc === 'deflate' ? zlib.createInflate() : null, parts = []; let size = 0;
      const from = un ? res.pipe(un) : res; res.on('error', stop); un?.on('error', () => { res.destroy(); no(fail('NETWORK')); });
      from.on('data', (d) => { size += d.length; if (size > (o.raw || MAX)) { res.destroy(); un?.destroy(); no(fail('BIG')); } else parts.push(d); });
      from.on('end', () => { const b = Buffer.concat(parts); if (o.raw) { /** @type {any} */ (out).bytes = b; return yes(out); } const cs = /charset=["']?([\w-]+)/i.exec(type)?.[1] || /<(?:meta|\?xml)[^>]{0,200}(?:charset|encoding)=["']?([\w-]+)/i.exec(b.toString('latin1', 0, 2048))?.[1] || 'utf-8'; try { out.body = new TextDecoder(cs).decode(b); } catch { out.body = b.toString('utf8'); } yes(out); });
    });
    req.on('error', stop); req.end();
  });
}
module.exports = { get, isPublic, retryAfter, AGENT };

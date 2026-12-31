// When are two links the same? Careful on purpose: only differences that can never matter are ignored.
const { createHash } = require('node:crypto'), MAX = 65536;
function link(raw) {
  const url = String(raw ?? '').trim();
  if (!url || url.length > MAX) return null;
  let u; try { u = new URL(url); } catch { return null; }
  const web = u.protocol === 'http:' || u.protocol === 'https:';
  // URL already lower-cases the scheme and host, drops the default port and adds "/" to an empty path
  return { url, key: web ? u.href : url, host: web ? u.hostname : null, web };
}
/** Links that lead to the same page although they are written differently. Joining them can always be undone. */
function looseKey(raw) {
  const l = link(raw); if (!l || !l.web) return null;
  const u = new URL(l.key);
  for (const k of [...u.searchParams.keys()]) if (/^(utm_\w+|fbclid|gclid|mc_cid|mc_eid|igshid)$/i.test(k)) u.searchParams.delete(k);
  return u.hostname.replace(/^www\./, '') + (u.port ? ':' + u.port : '') + u.pathname.replace(/\/+$/, '') + u.search + u.hash;
}
/** Stands for a link where the link itself must not be written down */
const hash = (key) => createHash('sha256').update('bookmark-saver:' + key).digest('hex').slice(0, 40);
module.exports = { link, looseKey, hash };

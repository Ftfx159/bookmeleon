// robots.txt: may this page be checked automatically?
/** Pattern with * and $, without regular expressions, so a hostile file cannot make it slow */
function fits(pattern, path) {
  const end = pattern.endsWith('$'), parts = (end ? pattern.slice(0, -1) : pattern).split('*'); if (!path.startsWith(parts[0])) return false; let at = parts[0].length;
  for (let i = 1; i < parts.length; i++) { if (end && i === parts.length - 1) return path.length - parts[i].length >= at && path.endsWith(parts[i]); const f = path.indexOf(parts[i], at); if (f < 0) return false; at = f + parts[i].length; }
  return !end || at === path.length;
}
const same = (s) => { try { return encodeURI(decodeURI(s)); } catch { return s; } };
function rules(text, me = 'bookmarksaver') {
  const groups = []; let g = null, open = false;
  for (const raw of String(text).slice(0, 512000).split(/\r\n|\r|\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i.exec(raw.split('#')[0].slice(0, 2000)); if (!m) continue; const k = m[1].toLowerCase();
    if (k === 'user-agent') { if (!open) groups.push(g = { who: [], rules: [] }); g.who.push(m[2].toLowerCase()); open = true; } else if ((k === 'allow' || k === 'disallow') && g) { open = false; if (m[2] && g.rules.length < 2000) g.rules.push({ ok: k === 'allow', p: same(m[2]) }); } else if (g) open = false;
  }
  const own = groups.filter((x) => x.who.some((w) => w === me)); return (own.length ? own : groups.filter((x) => x.who.includes('*'))).flatMap((x) => x.rules);
}
function allowed(list, path) { path = same(path); let best = null; for (const r of list) if (fits(r.p, path) && (!best || r.p.length > best.p.length || (r.p.length === best.p.length && r.ok))) best = r; return best ? best.ok : true; }
module.exports = { rules, allowed };

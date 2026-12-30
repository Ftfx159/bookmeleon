// Finds browsers three ways: Windows' own list, known folders, and folders that look like a browser.
const fs = require('node:fs'), path = require('node:path'), { execFile } = require('node:child_process'), { guard } = require('./paths');
const KNOWN = require('./browsers.json'), chromium = require('./readers/chromium'), firefox = require('./readers/firefox');
const ls = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } };
const has = (...p) => fs.existsSync(path.join(...p));
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const TOR = /tor browser/i;

/** The text of "reg query ... /s" into [{ id, name, exe }] */
function parseReg(text) {
  const out = new Map(); let key = '';
  for (const line of text.split(/\r?\n/)) {
    if (/^HKEY_/.test(line)) { key = line.trim(); continue; }
    const m = /StartMenuInternet\\([^\\]+)(\\.*)?$/i.exec(key), v = /^\s+(.+?)\s+REG_(?:EXPAND_)?SZ\s+(.*)$/.exec(line);
    if (!m || !v) continue;
    const b = out.get(m[1]) || { id: m[1], name: m[1], exe: null }; out.set(m[1], b);
    const sub = (m[2] || '').toLowerCase(), standard = /^\(.*\)$/.test(v[1]);
    if (!sub && standard && v[2]) b.name = v[2].trim();
    if (sub === '\\shell\\open\\command' && standard) b.exe = (/^"([^"]+)"/.exec(v[2]) || /^(.+?\.exe)/i.exec(v[2]) || [])[1] || null;
  }
  return [...out.values()];
}
const ask = (key, view) => new Promise((done) => execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'), ['query', `${key}\\Software\\Clients\\StartMenuInternet`, '/s', `/reg:${view}`], { windowsHide: true, timeout: 10000, maxBuffer: 4e6 }, (e, out) => done(e ? '' : out)));
async function registry(r) {
  if (r.test) return json(path.join(r.test, 'registry.json')) || [];
  const all = (await Promise.all([ask('HKCU', 64), ask('HKLM', 64), ask('HKLM', 32)])).flatMap(parseReg), seen = new Set();
  return all.filter((b) => { const k = (b.exe || b.id).toLowerCase(); if (seen.has(k) || (b.exe && !fs.existsSync(b.exe))) return false; seen.add(k); return true; });
}
function chromiumProfiles(dir) {
  const info = json(path.join(dir, 'Local State'))?.profile?.info_cache || {};
  const looks = (d) => has(d, 'Preferences') || chromium.files.some((f) => has(d, f));
  const list = ls(dir).filter((n) => !/^(guest|system) profile$/i.test(n) && looks(path.join(dir, n))).map((n) => ({ key: n, name: String(info[n]?.name || n), path: path.join(dir, n) }));
  if (!list.length && looks(dir)) list.push({ key: '.', name: 'Default', path: dir }); // older Opera keeps everything in one folder
  return list;
}
function firefoxProfiles(dir) {
  const found = new Map();
  const add = (p, name) => { p = path.resolve(p); if (!found.has(p.toLowerCase()) && has(p, 'places.sqlite')) found.set(p.toLowerCase(), { key: path.basename(p), name, path: p }); };
  let ini = ''; try { ini = fs.readFileSync(path.join(dir, 'profiles.ini'), 'utf8'); } catch {}
  for (const part of ini.split(/^\[/m)) {
    if (!/^Profile\d+\]/.test(part)) continue;
    const v = (k) => (new RegExp(`^${k}=(.*)$`, 'm').exec(part) || [])[1]?.trim();
    if (v('Path')) add(v('IsRelative') === '0' ? v('Path') : path.join(dir, v('Path')), v('Name') || 'Default');
  }
  for (const n of ls(path.join(dir, 'Profiles'))) add(path.join(dir, 'Profiles', n), n.replace(/^[^.]+\./, ''));
  return [...found.values()];
}
/** Folders nobody told us about that hold a Chromium browser profile */
function scan(base, skip, out = [], depth = 0) {
  for (const n of ls(base)) {
    const d = path.join(base, n);
    if (/^(EBWebView|Temp|Packages|node_modules)$/i.test(n) || skip.has(d.toLowerCase())) continue;
    if (has(d, 'Local State') && ls(d).some((p) => has(d, p, 'Preferences') && chromium.files.some((f) => has(d, p, f)))) out.push(d);
    else if (depth < 2) scan(d, skip, out, depth + 1);
  }
  return out;
}
async function detect(r, extra = []) {
  const reg = (await registry(r)).filter((b) => !TOR.test(`${b.name} ${b.exe}`)), out = [], used = new Set(), skip = new Set();
  const make = (key, name, engine, dir, exe) => {
    const reader = engine === 'chromium' ? chromium : firefox;
    let list = []; try { guard(r, dir); list = engine === 'chromium' ? chromiumProfiles(dir) : firefoxProfiles(dir); } catch {}
    const profiles = list.filter((p) => { try { guard(r, p.path); return true; } catch { return false; } }).map((p) => ({ ...p, state: reader.state(p.path) }));
    return { key, name, engine, dir, exe, profiles };
  };
  for (const k of KNOWN) {
    const hit = reg.find((b) => b.exe && new RegExp(k.exe, 'i').test(b.exe)), dirs = [path.join(k.at === 'local' ? r.local : r.roaming, ...k.dir.split('/'))];
    if (k.store) for (const n of ls(path.join(r.local, 'Packages'))) if (n.startsWith(k.store)) dirs.push(path.join(r.local, 'Packages', n, 'LocalCache', 'Roaming', ...k.dir.split('/')));
    dirs.forEach((d) => skip.add(d.toLowerCase()));
    if (hit) used.add(hit);
    const b = make(k.key, k.name, k.engine, dirs[0], hit?.exe || null);
    for (const d of dirs.slice(1)) b.profiles.push(...make(k.key, k.name, k.engine, d, null).profiles);
    if (hit || b.profiles.length) out.push(b);
  }
  for (const d of [...scan(r.local, skip), ...scan(r.roaming, skip), ...extra]) {
    const rel = path.relative(r.local, d).startsWith('..') ? path.relative(r.roaming, d) : path.relative(r.local, d), parts = rel.split(path.sep).filter((x) => !/^user data$/i.test(x));
    const engine = has(d, 'profiles.ini') ? 'firefox' : 'chromium', name = parts.at(-1) || path.basename(d), hit = reg.find((b) => !used.has(b) && b.name.toLowerCase().includes(name.toLowerCase()));
    if (hit) used.add(hit);
    const b = make(`folder:${rel.toLowerCase()}`, hit?.name || name, engine, d, hit?.exe || null); if (b.profiles.length) out.push(b);
  }
  // known to Windows, but in a format this app cannot read
  for (const b of reg) if (!used.has(b) && !/iexplore/i.test(b.id)) out.push({ key: `registry:${b.id.toLowerCase()}`, name: b.name, engine: null, dir: null, exe: b.exe, profiles: [] });
  return out;
}
module.exports = { detect, parseReg, KNOWN };

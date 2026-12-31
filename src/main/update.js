// Newer versions of BookMeleon. Our website says which one is the newest; the file comes from our GitHub releases.
// Nothing about this PC or its bookmarks is sent, and nothing is installed before the user says so.
const fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto');
const ASK = 'https://ftfxtechsolutions.com/api/bookmeleon/windows-app', NUMBER = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/, HEADERS = { 'User-Agent': 'BookMeleon' };
const fail = (code) => Object.assign(new Error(code), { code });
const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
/** Only our own file at our own address, with a complete fingerprint, is believed */
const official = (n) => typeof n?.version === 'string' && NUMBER.test(n.version) && n.url === `https://github.com/Ftfx159/bookmeleon/releases/download/v${n.version}/BookMeleon-Setup-${n.version}.exe` && /^[0-9a-f]{64}$/.test(n.sha256);
/** The newer version, or null when this is the newest one */
async function look(version, get) {
  let n; try { const r = await get(ASK, { headers: HEADERS, credentials: 'omit', signal: AbortSignal.timeout(15000) }); if (!r.ok) throw fail('UPDATE_ASK'); n = await r.json(); } catch { throw fail('UPDATE_ASK'); }
  if (!official(n)) throw fail('UPDATE_ASK'); return newer(n.version, version) ? { version: n.version, url: n.url, sha256: n.sha256 } : null;
}
const hashOf = (file) => new Promise((yes) => { const h = createHash('sha256'); fs.createReadStream(file).on('data', (d) => h.update(d)).on('error', () => yes(null)).on('end', () => yes(h.digest('hex'))); });
const fileOf = (dir, n) => path.join(dir, `BookMeleon-Setup-${n.version}.exe`);
/** Downloads the installer and keeps it only if its fingerprint is right */
async function download(n, dir, get, report = (_) => {}) {
  if (!official(n)) throw fail('UPDATE_FILE'); const file = fileOf(dir, n), part = file + '.part'; if ((await hashOf(file)) === n.sha256) return file;
  await fs.promises.mkdir(dir, { recursive: true }); const h = createHash('sha256'); let got = 0, shown = -1;
  try {
    const r = await get(n.url, { headers: HEADERS, credentials: 'omit', signal: AbortSignal.timeout(1800000) }); if (!r.ok || !r.body) throw fail('UPDATE_LOAD'); const total = Number(r.headers.get('content-length')) || 0, out = await fs.promises.open(part, 'w');
    try { for await (const c of r.body) { got += c.length; if (got > 5e8) throw fail('UPDATE_LOAD'); h.update(c); await out.writeFile(c); const p = total ? Math.min(100, Math.floor((got / total) * 100)) : 0; if (p !== shown) report(shown = p); } } finally { await out.close(); }
  } catch { await fs.promises.rm(part, { force: true }); throw fail('UPDATE_LOAD'); }
  if (h.digest('hex') !== n.sha256) { await fs.promises.rm(part, { force: true }); throw fail('UPDATE_FILE'); } await fs.promises.rename(part, file); return file;
}
/** Installers that are no longer needed, and downloads that were cut off */
async function tidy(dir, version) { for (const f of await fs.promises.readdir(dir).catch(() => [])) { const v = /^BookMeleon-Setup-(\d+\.\d+\.\d+)\.exe(\.part)?$/.exec(f); if (v && (v[2] || !newer(v[1], version))) await fs.promises.rm(path.join(dir, f), { force: true }).catch(() => {}); } }
/** Windows shows one notification for each version: true the first time it is asked about one */
function firstTime(dir, version) { const f = path.join(dir, 'told.json'); try { if (JSON.parse(fs.readFileSync(f, 'utf8')).version === version) return false; } catch {} fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, JSON.stringify({ version })); return true; }
/** The installer replaces the app without questions and opens it again */
const FLAGS = ['--updated', '/S', '--force-run'];
module.exports = { look, download, tidy, firstTime, hashOf, newer, official, FLAGS, ASK };

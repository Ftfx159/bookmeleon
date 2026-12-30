// Tells browsers where the connector's bridge program is. Only an installed app does this, and only after the user asks for the connector.
const fs = require('node:fs'), path = require('node:path'), { execFile } = require('node:child_process');
const HOST = 'com.ftfxtechsolutions.bookmarksaver', KEYS = ['Google\\Chrome', 'Chromium', 'Microsoft\\Edge', 'BraveSoftware\\Brave-Browser', 'Vivaldi'].map((k) => `HKCU\\Software\\${k}\\NativeMessagingHosts\\${HOST}`);
const manifest = (exe) => ({ name: HOST, description: 'Bookmark Saver connector', path: exe, type: 'stdio', allowed_origins: require('../engine/connector-ids.json').map((i) => `chrome-extension://${i}/`) });
const reg = (a) => new Promise((yes, no) => execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'), a, { windowsHide: true, timeout: 10000 }, (e) => (e ? no(e) : yes(0))));
async function register(dir, exe) { const f = path.join(dir, 'native-host.json'); fs.writeFileSync(f, JSON.stringify(manifest(exe), null, 2)); for (const k of KEYS) await reg(['add', k, '/ve', '/t', 'REG_SZ', '/d', f, '/f']); }
module.exports = { register, manifest, HOST, KEYS };

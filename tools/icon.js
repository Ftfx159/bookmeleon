// Draws the icons of the app, the installer and the connector from the two logo files. Small sizes use the bolder one.
const { app, BrowserWindow } = require('electron'), path = require('node:path'), fs = require('node:fs'), os = require('node:os'); app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'bs-shots-'))); setTimeout(() => app.exit(2), 30000);
const SIZES = [16, 20, 24, 32, 48, 64, 128, 256], root = path.join(__dirname, '..'), url = (...f) => `data:image/svg+xml;base64,${fs.readFileSync(path.join(root, ...f)).toString('base64')}`;
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 300, height: 300, show: false, webPreferences: { sandbox: true } }); await w.loadURL('data:text/html,<canvas></canvas>');
  const png = (await w.webContents.executeJavaScript(`Promise.all(${JSON.stringify(SIZES.map((n) => [n, n <= 32 ? url('src', 'ui', 'logo.svg') : url('build', 'logo.svg')]))}.map(async([n,u])=>{const i=new Image(n,n);i.src=u;await i.decode();const c=document.createElement('canvas');c.width=c.height=n;c.getContext('2d').drawImage(i,0,0,n,n);return c.toDataURL('image/png').split(',')[1]}))`)).map((/** @type {string} */ s) => Buffer.from(s, 'base64'));
  const head = Buffer.alloc(6 + 16 * png.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(png.length, 4); let at = head.length;
  png.forEach((/** @type {Buffer} */ d, /** @type {number} */ i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = SIZES[i] % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(d.length, o + 8); head.writeUInt32LE(at, o + 12); at += d.length; });
  fs.writeFileSync(path.join(root, 'build', 'icon.ico'), Buffer.concat([head, ...png])); for (const n of [16, 32, 48, 128]) fs.writeFileSync(path.join(root, 'connector', `icon${n}.png`), png[SIZES.indexOf(n)]);
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });

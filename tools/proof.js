// Stage 0: what the plan depends on, tried inside Electron itself, with made-up data only.
const { app, utilityProcess, Notification } = require('electron'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-proof-')); app.setPath('userData', path.join(dir, 'user'));
setTimeout(() => { console.log('TIMED OUT'); app.exit(2); }, 40000);
app.whenReady().then(() => {
  console.log('electron', process.versions.electron, 'node', process.versions.node);
  console.log('Notification.handleActivation:', typeof Notification.handleActivation);
  const p = utilityProcess.fork(path.join(__dirname, 'proof-engine.js'), [dir], { stdio: 'pipe' });
  p.stdout.on('data', (d) => console.log(String(d).trim())); p.stderr.on('data', (d) => console.log(String(d).trim()));
  p.on('exit', (c) => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} app.exit(c); });
});

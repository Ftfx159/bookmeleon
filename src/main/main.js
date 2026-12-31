// Windows, tray, notifications and opening links. The library and the internet live in two other processes.
const { app, BrowserWindow, ipcMain, protocol, utilityProcess, MessageChannelMain, Notification, Tray, Menu, shell, dialog, clipboard, nativeTheme, globalShortcut, powerMonitor, net, session } = require('electron');
const fs = require('node:fs'), path = require('node:path'), { spawn } = require('node:child_process'), { METHODS } = require('../engine/service'), { roots } = require('../engine/paths'), { say, pick } = require('./words'), { CLSID, toast, clicked } = require('./notify'), native = require('./native'), update = require('./update');
const VERSION = require('../../package.json').version, LIVE = app.isPackaged, QUIET = !LIVE && ['1', 'away'].includes(process.env.BOOKMELEON_QUIET), AWAY = QUIET && process.env.BOOKMELEON_QUIET === 'away', NAME = 'BookMeleon', ID = 'com.ftfxtechsolutions.bookmeleon', UI = path.join(__dirname, '..', 'ui');
let test = null; if (!LIVE) try { test = roots({ packaged: false }).test; } catch (e) { console.error(e.message); app.exit(1); process.exit(1); }
if (test) app.setPath('userData', path.join(test, 'app')); else app.setPath('userData', path.join(app.getPath('appData'), NAME));
app.setAppUserModelId(ID); if (LIVE) app.setToastActivatorCLSID(CLSID);
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
// The finished app does not start with a door open for remote control or weaker protection.
const DOORS = ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk', 'load-extension', 'disable-web-security', 'no-sandbox', 'js-flags', 'renderer-cmd-prefix', 'utility-cmd-prefix', 'gpu-launcher', 'host-rules', 'ignore-certificate-errors']; if (LIVE && DOORS.some((d) => app.commandLine.hasSwitch(d))) { app.exit(1); process.exit(1); }
const first = app.requestSingleInstanceLock(); if (!first) app.exit(0);

let win = null, quick = null, tray = null, engine = null, fetcher = null, leaving = false, settings = {}, next = 0, crashes = [], ready = false; const asked = new Map(), toasts = new Set();
const lang = () => pick(settings['ui.lang']), word = (k, v) => say(lang(), k, v), tell = (e, d) => { for (const w of [win, quick]) if (w && !w.isDestroyed()) w.webContents.send('event', e, d); };

// ---------- the two helper processes
function call(name, ...args) { return new Promise((yes, no) => { if (!engine) return no(Object.assign(new Error('stopped'), { code: 'STOPPED' })); const id = ++next; asked.set(id, [yes, no]); engine.postMessage({ id, name, args }); }); }
/** The process that reads websites runs only while there is something to read. */
function startFetcher() {
  if (leaving) return; if (fetcher) { if (fetcher.pid) join(); return; } const f = fetcher = utilityProcess.fork(path.join(__dirname, '..', 'fetcher', 'process.js'), [], { serviceName: 'BookMeleon websites', stdio: 'ignore' });
  f.on('spawn', () => join()); f.on('exit', () => { if (fetcher === f) { fetcher = null; engine?.postMessage({ lost: true }); } });
}
/** Connect engine and fetcher directly */
function join() { if (!engine || !fetcher) return; const { port1, port2 } = new MessageChannelMain(); engine.postMessage({ fetcher: true }, [port1]); fetcher.postMessage({ go: true }, [port2]); }
function startEngine() {
  const e = engine = utilityProcess.fork(path.join(__dirname, '..', 'engine', 'process.js'), [JSON.stringify({ dir: app.getPath('userData'), pipeDir: test || app.getPath('userData'), packaged: LIVE, options: test && process.env.BOOKMELEON_OPTIONS ? JSON.parse(process.env.BOOKMELEON_OPTIONS) : {} })], { serviceName: 'BookMeleon library', stdio: 'ignore' });
  e.on('message', (m) => { if (m.event) return heard(m.event, m.data); const w = asked.get(m.id); asked.delete(m.id); if (w) 'error' in m ? w[1](Object.assign(new Error(m.error), { code: m.error })) : w[0](m.value); });
  e.on('exit', () => { if (engine !== e) return; engine = null; for (const [, no] of asked.values()) no(Object.assign(new Error('stopped'), { code: 'STOPPED' })); asked.clear(); if (leaving) return; const t = Date.now(); crashes = [...crashes.filter((x) => t - x < 60000), t]; if (crashes.length <= 3) { startEngine(); tell('restarted', {}); } else tell('stopped', {}); });
}
function heard(e, d) {
  if (e === 'need') return startFetcher(); if (e === 'idle') { const f = fetcher; fetcher = null; f?.kill(); return; }
  if (e === 'ready' || e === 'restored') { call('state').then((s) => { settings = s.settings || {}; ready = true; apply(); daily(); }).catch(() => {}); report(); } if (e === 'settings') { Object.assign(settings, d); apply(Object.keys(d)); daily(); } if (e === 'notice') notice(d);
  if (e === 'joined') notice({ kind: 'text', title: word('joined.title'), text: word('joined.text', { names: d.names.slice(0, 5).join(' · ') }) }); if (e === 'attention') notice({ kind: 'text', title: word('held.title'), text: word('held.text', { n: d.n }) }); if (e === 'status' && d.status === 'connector') notice({ kind: 'text', title: word('connector.need'), text: word('browsers.encrypted') }); tell(e, d);
}
// ---------- newer versions. First after the first setup, then once a day, unless the user switched it off.
const NEW = path.join(app.getPath('userData'), 'updates'), DAY = 86400000, updater = { get: null }; let fresh = null, looked = 0, busyWith = null, setup = null;
/** A connection of its own, without cookies. The window itself still cannot reach the internet. A development build never asks our website. */
const get = (u, o) => (updater.get ? updater.get(u, o) : LIVE ? session.fromPartition('updates').fetch(u, o) : Promise.reject(new Error('development build')));
async function lookNew() { looked = Date.now(); try { fresh = await update.look(VERSION, get); } catch (e) { looked -= DAY - 3600000; throw e; } tell('newer', { version: fresh?.version || null }); return fresh?.version || null; }
async function daily() { if (!ready || !settings['first.done'] || settings['app.updates'] === false || Date.now() - looked < DAY || !net.isOnline() || (!LIVE && !updater.get)) return; try { const v = await lookNew(); if (v && update.firstTime(NEW, v)) notice({ kind: 'newer', version: v }); } catch {} }
function getNew() { if (!fresh) throw Object.assign(new Error(''), { code: 'UPDATE_ASK' }); return (busyWith ??= update.download(fresh, NEW, get, (percent) => tell('updating', { percent })).then(() => true).finally(() => { busyWith = null; })); }
/** The file is checked once more right before it is opened */
async function installNew() { if (!fresh) return false; const file = await update.download(fresh, NEW, get); if (!LIVE) { app.emit('test-install', file); return true; } setup = file; setTimeout(() => app.quit(), 400); return true; }
/** The last thing the app does. If Windows does not start the installer, the app opens again. */
function bye() { globalShortcut.unregisterAll(); if (!setup) return app.exit(0); const p = spawn(setup, update.FLAGS, { detached: true, stdio: 'ignore', shell: false }); p.once('spawn', () => { p.unref(); app.exit(0); }); p.once('error', () => { app.relaunch(); app.exit(0); }); }

const report = () => { if (engine) call('net', { online: net.isOnline(), battery: powerMonitor.isOnBatteryPower() }).catch(() => {}); };

// ---------- notifications
function notice(n) {
  if (!['text', 'remind', 'reminds', 'newer'].includes(n.kind) && settings['notify.on'] === false) return; const xml = toast(lang(), n); if (!LIVE) { app.emit('test-notice', xml, n); return; } // showing one writes to the registry, so a development build never does
  const t = new Notification({ toastXml: xml }); toasts.add(t); for (const e of ['close', 'failed']) t.on(/** @type {any} */ (e), () => toasts.delete(t)); t.show(); if (toasts.size > 50) toasts.delete(toasts.values().next().value);
}
async function activated(raw) { const c = clicked(raw); if (c.do === 'open') await openChange(c.change).catch(() => show('updates')); else if (c.do === 'visit') { if (!(await visit(c.id).catch(() => false))) show('reminders'); } else if (c.do === 'later') { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); await call('remind', { ids: [c.id] }, d.getTime()).catch(() => {}); tell('watch', { id: c.id }); } else show(c.do === 'show' ? undefined : c.do); }

// ---------- opening links. Only http and https, and only links read from the library.
const web = (u) => { try { return /^https?:$/.test(new URL(u).protocol) ? u : null; } catch { return null; } };
async function go(url, key) {
  url = web(url); if (!url) return false; if (key) { const b = (await call('openers')).find((x) => x.key === key); if (b && path.isAbsolute(b.exe) && fs.existsSync(b.exe)) { if (LIVE) spawn(b.exe, [url], { detached: true, stdio: 'ignore', shell: false }).unref(); else app.emit('test-open', url, b.key); return true; } }
  if (LIVE) await shell.openExternal(url); else app.emit('test-open', url); return true;
}
async function visit(id, key) { const ok = await go(await call('linkOf', id), key); if (ok) call('opened', id).catch(() => {}); return ok; }
async function openChange(change) { const c = await call('linkOfChange', change); if (!c) return show('updates'); await call('seen', [change]); tell('watch', { id: c.bookmark }); call('opened', c.bookmark).catch(() => {}); return go(c.url); }

// ---------- the window
const SECURE = { contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, webviewTag: false, spellcheck: false, preload: path.join(__dirname, 'preload.js') };
function make(file, o) { const w = new BrowserWindow({ show: false, backgroundColor: '#f1f4fa', icon: path.join(__dirname, '..', '..', 'build', 'icon.ico'), title: NAME, ...o, webPreferences: { ...SECURE, additionalArguments: [`--names=${JSON.stringify([...METHODS, ...Object.keys(MINE)])}`], offscreen: QUIET && !AWAY } }); w.removeMenu(); w.loadURL(`app://ui/${file}`); return w; }
/** The window's own title bar is part of the design; Windows still draws the three buttons */
const BAR = { color: '#f1f4fa', symbolColor: '#101a30', height: 56 }; nativeTheme.themeSource = 'light';
function show(view) {
  if (win && !win.isDestroyed()) { if (view) win.webContents.send('event', 'go', { view }); if (!QUIET) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } return; }
  win = make(`index.html${view ? `#${view}` : ''}`, { ...(AWAY ? { x: -6000, y: -6000, skipTaskbar: true, focusable: false } : {}), width: 1240, height: 800, minWidth: 800, minHeight: 560, titleBarStyle: 'hidden', titleBarOverlay: BAR }); win.once('ready-to-show', () => { if (!QUIET) win.show(); else if (AWAY) win.showInactive(); }); win.on('closed', () => { win = null; call('vaultLock').catch(() => {}); if (!leaving && settings['app.tray'] === false) app.quit(); });
}
function showQuick() { if (quick && !quick.isDestroyed()) return quick.isVisible() ? quick.close() : quick.show(); quick = make('quick.html', { width: 640, height: 440, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true }); quick.once('ready-to-show', () => { if (!QUIET) quick.show(); }); quick.on('blur', () => { if (!QUIET && quick && !quick.isDestroyed()) quick.close(); }); quick.on('closed', () => { quick = null; }); }
function apply(keys) {
  const has = (k) => !keys || keys.includes(k); if (QUIET) return;
  if (has('ui.lang') || !tray) { tray ??= new Tray(path.join(__dirname, '..', '..', 'build', 'icon.ico')); tray.setToolTip(NAME); tray.removeAllListeners('click'); tray.on('click', () => show()); tray.setContextMenu(Menu.buildFromTemplate([{ label: word('tray.open'), click: () => show() }, { label: word('quick.title'), click: showQuick }, { type: 'separator' }, { label: word('tray.quit'), click: () => app.quit() }])); }
  if (has('key.quick')) { globalShortcut.unregisterAll(); if (settings['key.quick']) try { globalShortcut.register(settings['key.quick'], showQuick); } catch {} } if (LIVE && has('app.login') && (keys || settings['app.login'])) app.setLoginItemSettings({ name: NAME, openAtLogin: Boolean(settings['app.login']), args: ['--hidden'] });
}

// ---------- what the window may ask of this process
const number = (v) => Number.isSafeInteger(v) && v > 0, connectorDir = LIVE ? path.join(process.resourcesPath, 'connector') : path.join(__dirname, '..', '..', 'connector');
const MINE = {
  async open(id, key) { return visit(id, typeof key === 'string' ? key : undefined); }, async openMany(ids) { if (!Array.isArray(ids) || ids.length > 20) return 0; let n = 0; for (const i of ids) if (await visit(i)) n++; return n; }, async archive(id) { const u = await call('linkOf', id); return u ? go(`https://web.archive.org/web/2/${u}`) : false; }, openChange: (id) => (number(id) ? openChange(id) : false), openers: async () => (await call('openers')).map((b) => ({ key: b.key, name: b.name })),
  async openPrivate(id) { return go(await call('vaultLink', id)); },
  async pickSyncFolder() { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); if (r.canceled || !r.filePaths[0]) return null; await call('set', 'pair.dir', r.filePaths[0]); return call('pairNow'); },
  lookNew, getNew, installNew, newer: () => fresh?.version || null, whatsNew: () => go('https://github.com/Ftfx159/bookmeleon/releases'),
  copy(s) { if (typeof s === 'string' && s.length < 5e6) clipboard.writeText(s); }, about: () => ({ version: VERSION, test: !LIVE, folder: app.getPath('userData') }), closeQuick() { quick?.close(); }, async openQuick(id) { quick?.close(); return visit(id); },
  async importFile() { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: word('import.files'), extensions: ['html', 'htm', 'csv', 'json'] }] }); if (r.canceled || !r.filePaths[0]) return null; const f = r.filePaths[0]; if (fs.statSync(f).size > 64 * 1048576) throw Object.assign(new Error('big'), { code: 'BIG' }); return { name: path.basename(f), ...(await call('importRead', path.basename(f), await fs.promises.readFile(f, 'utf8'))) }; },
  async exportFile(kind, target, title) { const ext = { html: 'html', csv: 'csv', json: 'json', page: 'html' }[kind]; if (!ext) return null; const r = await dialog.showSaveDialog(win, { defaultPath: `${kind === 'page' && typeof title === 'string' ? title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim().slice(0, 80) || 'bookmarks' : 'bookmarks'}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }); if (r.canceled || !r.filePath) return null; const text = await call('exportText', kind, target || null, title), tmp = r.filePath + '.tmp'; await fs.promises.writeFile(tmp, text); await fs.promises.rename(tmp, r.filePath); return path.basename(r.filePath); },
  async pickBackupFolder() { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); if (r.canceled || !r.filePaths[0]) return null; await call('set', 'backup.dir', r.filePaths[0]); return r.filePaths[0]; },
  async addBrowserFolder() { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] }); if (r.canceled || !r.filePaths[0]) return null; const was = (await call('browsers')).length; await call('addFolder', r.filePaths[0]); return (await call('browsers')).length - was; },
  async connector() { if (LIVE) await native.register(app.getPath('userData'), path.join(process.resourcesPath, 'bridge', 'bookmeleon-bridge.exe')); return { folder: connectorDir }; }, showConnector() { if (LIVE) shell.openPath(connectorDir); else app.emit('test-folder', connectorDir); },
};
const mine = (e) => { const f = e.senderFrame; return Boolean(f) && !f.parent && f.url.startsWith('app://ui/') && [win, quick].some((w) => w && !w.isDestroyed() && w.webContents === e.sender); };
ipcMain.handle('call', async (e, name, args) => { if (!mine(e) || typeof name !== 'string' || !Array.isArray(args) || args.length > 4) return { error: 'INPUT' }; try { return { value: Object.hasOwn(MINE, name) ? await MINE[name](...args) : METHODS.includes(name) ? await call(name, ...args) : await Promise.reject(Object.assign(new Error(''), { code: 'INPUT' })) }; } catch (x) { return { error: x.code || 'FAILED' }; } });

// ---------- start and stop
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml' }, CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
app.on('web-contents-created', (_, c) => { c.on('will-navigate', (e) => e.preventDefault()); c.on('will-attach-webview', (e) => e.preventDefault()); c.setWindowOpenHandler(() => ({ action: 'deny' })); });
app.on('second-instance', (_, a) => { if (!a.includes('--hidden')) show(); }); app.on('window-all-closed', () => { if (settings['app.tray'] === false && ready) app.quit(); });
app.on('before-quit', (e) => { if (leaving) return; leaving = true; if (!engine && !setup) return; e.preventDefault(); if (!engine) return bye(); const end = setTimeout(bye, 5000); engine.on('message', (m) => { if (m.event === 'stopped') { clearTimeout(end); bye(); } }); engine.postMessage({ stop: true }); });
if (first) app.whenReady().then(() => {
  const deny = session.defaultSession; deny.setPermissionRequestHandler((_, __, cb) => cb(false)); deny.setPermissionCheckHandler(() => false); deny.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(app:\/\/ui\/|devtools:)/.test(d.url) }));
  protocol.handle('app', async (r) => { const u = new URL(r.url), f = u.pathname.slice(1); if (u.host === 'ui' && f.startsWith('icon/')) { const i = await call('iconOf', decodeURIComponent(f.slice(5))).catch(() => null); return i ? new Response(new Uint8Array(i.data), { headers: { 'content-type': i.type, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'", 'cache-control': 'max-age=3600' } }) : new Response('', { status: 404 }); } if (u.host !== 'ui' || !/^(lang\/)?[a-z]+\.(html|css|js|json|svg)$/.test(f)) return new Response('', { status: 404 }); try { return new Response(new Uint8Array(await fs.promises.readFile(path.join(UI, f))), { headers: { 'content-type': `${TYPES[f.split('.').pop()]}; charset=utf-8`, 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } }); } catch { return new Response('', { status: 404 }); } });
  startEngine(); if (LIVE) { Notification.handleActivation((d) => { activated(d.arguments); }); Notification.isSupported(); } // the second call makes Windows deliver clicks on old notifications
  if (LIVE && fs.existsSync(path.join(app.getPath('userData'), 'native-host.json'))) native.register(app.getPath('userData'), path.join(process.resourcesPath, 'bridge', 'bookmeleon-bridge.exe')).catch(() => {});
  if (!process.argv.some((a) => /^(--hidden|[-/]Embedding)$/i.test(a))) show(); if (LIVE) update.tidy(NEW, VERSION); setInterval(report, 30000); setInterval(daily, 600000); for (const e of ['resume', 'on-battery', 'on-ac', 'unlock-screen']) powerMonitor.on(/** @type {any} */ (e), report); for (const e of ['resume', 'unlock-screen']) powerMonitor.on(/** @type {any} */ (e), () => { if (engine) call('wake').catch(() => {}); }); for (const e of ['lock-screen', 'suspend']) powerMonitor.on(/** @type {any} */ (e), () => { if (engine) call('vaultLock').catch(() => {}); });
});
if (!LIVE) module.exports = { activated, call, show, showQuick, windows: () => ({ win, quick }), engine: () => engine, fetcher: () => fetcher, updater, daily };

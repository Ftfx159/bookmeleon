// Sends the bookmark tree to the Bookmark Saver app on this PC. It only ever reads bookmarks.
const HOST = 'com.ftfxtechsolutions.bookmarksaver', PART = 1000, AGAIN = 6 * 60; // minutes between full checks
let port = null, soon = 0, run = 0, sending = false, dirty = false;

function flat(tree) {
  const items = [], todo = [{ list: tree[0]?.children || [], folder: [] }];
  while (todo.length) {
    const { list, folder } = todo.pop();
    for (const n of list) if (n.url) items.push({ id: n.id, url: n.url, title: n.title, folder, position: n.index ?? 0, added: n.dateAdded ?? null }); else if (folder.length < 100) todo.push({ list: n.children || [], folder: [...folder, n.title] });
  }
  return items;
}
async function me() { let { id } = await chrome.storage.local.get('id'); if (!id) { id = crypto.randomUUID(); await chrome.storage.local.set({ id }); } return id; }
async function connect() {
  if (port) return;
  let p; try { p = chrome.runtime.connectNative(HOST); } catch { return; }
  port = p;
  p.onMessage.addListener((m) => { if (m?.t === 'send') send(); });
  p.onDisconnect.addListener(() => { void chrome.runtime.lastError; if (port === p) port = null; }); // the app is closed: the alarm tries again
  const id = await me(); if (port === p) p.postMessage({ t: 'hello', v: 1, id, brands: (navigator.userAgentData?.brands || []).map((b) => b.brand) });
}
async function send() {
  if (!port) return; if (sending) { dirty = true; return; }
  sending = true; dirty = false; const p = port;
  try {
    const items = flat(await chrome.bookmarks.getTree()), n = ++run; if (port !== p) return;
    p.postMessage({ t: 'start', run: n, count: items.length });
    for (let i = 0; i < items.length; i += PART) p.postMessage({ t: 'items', run: n, items: items.slice(i, i + PART) });
    p.postMessage({ t: 'end', run: n });
  } catch {} finally { sending = false; if (dirty) send(); }
}
const later = () => { clearTimeout(soon); soon = setTimeout(() => (port ? send() : connect()), 400); };
for (const e of ['onCreated', 'onChanged', 'onMoved', 'onRemoved', 'onChildrenReordered', 'onImportEnded']) chrome.bookmarks[e].addListener(later);
chrome.runtime.onStartup.addListener(connect); chrome.runtime.onInstalled.addListener(connect);
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'connect') connect(); if (a.name === 'all') later(); });
chrome.alarms.create('connect', { periodInMinutes: 1 }); chrome.alarms.create('all', { periodInMinutes: AGAIN });
connect();

// Reads the bookmark file of Chrome, Edge, Brave and similar browsers. Never writes, never decrypts.
const fs = require('node:fs'), path = require('node:path'), { fromChromium } = require('../time');
/** @type {[string, string[], string][]} */
const PAIRS = [['Bookmarks', ['EncryptedBookmarks2', 'EncryptedBookmarks'], ''], ['AccountBookmarks', ['EncryptedAccountBookmarks2', 'EncryptedAccountBookmarks'], 'a:']];
const STALE = 10 * 60000, MAX_FILE = 128 * 1048576, MAX_ITEMS = 500000, MAX_DEPTH = 200;
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };

/** 'ready', 'connector' (encrypted, or the readable file is out of date) or 'empty' (no bookmarks yet) */
function state(profile) {
  let any = false;
  for (const [plain, secret] of PAIRS) {
    const p = mtime(path.join(profile, plain)), s = Math.max(...secret.map((f) => mtime(path.join(profile, f))));
    if (s && (!p || s - p > STALE)) return 'connector';
    if (p) any = true;
  }
  return any ? 'ready' : 'empty';
}
function parse(text, prefix = '') {
  const data = JSON.parse(text);
  if (!data || typeof data.roots !== 'object' || !data.roots) throw new Error('Not a bookmark file.');
  const items = [];
  for (const [key, root] of Object.entries(data.roots)) {
    if (!root || typeof root !== 'object' || root.type !== 'folder' || key === 'trash') continue;
    const todo = [{ node: root, folder: [String(root.name || key)] }];
    while (todo.length) {
      const { node, folder } = todo.pop();
      (Array.isArray(node.children) ? node.children : []).forEach((c, position) => {
        if (!c || typeof c !== 'object') return;
        if (c.type === 'folder') { if (folder.length < MAX_DEPTH) todo.push({ node: c, folder: [...folder, String(c.name ?? '')] }); return; }
        if (c.type !== 'url' || typeof c.url !== 'string') return;
        if (items.length >= MAX_ITEMS) throw new Error('Too many bookmarks.');
        const d = c.meta_info && (c.meta_info.Description ?? c.meta_info.description);
        items.push({ nativeId: prefix + (c.guid || `id:${c.id}`), url: c.url, title: String(c.name ?? ''), folder, position, addedAt: fromChromium(c.date_added), modifiedAt: null, description: typeof d === 'string' && d ? d : null, tags: [] });
      });
    }
  }
  return items;
}
function read(profile) {
  const s = state(profile);
  if (s !== 'ready') return { state: s, items: [] };
  const items = [];
  for (const [plain, , prefix] of PAIRS) {
    const f = path.join(profile, plain); if (!fs.existsSync(f)) continue;
    if (fs.statSync(f).size > MAX_FILE) throw new Error('The bookmark file is too large.');
    items.push(...parse(fs.readFileSync(f, 'utf8'), prefix));
  }
  return { state: 'ready', items };
}
module.exports = { read, parse, state, files: PAIRS.flatMap(([p, s]) => [p, ...s]) };

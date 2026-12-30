// The window gets these named functions and nothing else.
const { contextBridge, ipcRenderer } = require('electron');
const names = JSON.parse(process.argv.find((a) => a.startsWith('--names=')).slice(8)), api = {};
for (const n of names) api[n] = (...a) => ipcRenderer.invoke('call', n, a);
api.on = (fn) => { ipcRenderer.on('event', (_, e, d) => fn(e, d)); };
contextBridge.exposeInMainWorld('bs', api);

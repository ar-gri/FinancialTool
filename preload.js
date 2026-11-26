const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kakeibo', {
  load: () => ipcRenderer.invoke('store:load'),
  save: (data) => ipcRenderer.invoke('store:save', data),
  saveReceipt: (bytes, mimeType) => ipcRenderer.invoke('receipt:save', bytes, mimeType),
  // Set KAKEIBO_SEED=1 to start an empty store with the mockup's sample data.
  seed: process.env.KAKEIBO_SEED === '1',
});

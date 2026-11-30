const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kakeibo', {
  load: () => ipcRenderer.invoke('store:load'),
  save: (data) => ipcRenderer.invoke('store:save', data),
  saveReceipt: (bytes, mimeType) => ipcRenderer.invoke('receipt:save', bytes, mimeType),
});

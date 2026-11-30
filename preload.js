const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kakeibo', {
  load: () => ipcRenderer.invoke('store:load'),
  save: (data) => ipcRenderer.invoke('store:save', data),
  saveReceipt: (bytes, mimeType) => ipcRenderer.invoke('receipt:save', bytes, mimeType),
  comdirect: {
    status: () => ipcRenderer.invoke('comdirect:status'),
    saveCredentials: (credentials) => ipcRenderer.invoke('comdirect:save-credentials', credentials),
    clear: () => ipcRenderer.invoke('comdirect:clear'),
    startLogin: () => ipcRenderer.invoke('comdirect:start-login'),
    confirmTan: (tan) => ipcRenderer.invoke('comdirect:confirm-tan', tan),
    cancelLogin: () => ipcRenderer.invoke('comdirect:cancel-login'),
  },
  // Set KAKEIBO_SEED=1 to start an empty store with the mockup's sample data.
  seed: process.env.KAKEIBO_SEED === '1',
});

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
    fetchTransactions: (windowDays) => ipcRenderer.invoke('comdirect:fetch', windowDays),
  },
});

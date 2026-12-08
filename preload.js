const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kakeibo', {
  load: () => ipcRenderer.invoke('store:load'),
  save: (data) => ipcRenderer.invoke('store:save', data),
  saveReceipt: (bytes, mimeType) => ipcRenderer.invoke('receipt:save', bytes, mimeType),
  readReceipt: (path) => ipcRenderer.invoke('receipt:read', path),
  reset: () => ipcRenderer.invoke('app:reset'),
  sync: {
    secretGet: (name) => ipcRenderer.invoke('sync:secret-get', name),
    secretSet: (name, value) => ipcRenderer.invoke('sync:secret-set', name, value),
    secretRemove: (name) => ipcRenderer.invoke('sync:secret-remove', name),
    secretClear: () => ipcRenderer.invoke('sync:secret-clear'),
    fetch: (url, init) => ipcRenderer.invoke('sync:fetch', url, init),
    openLogin: (url) => ipcRenderer.invoke('sync:open-login', url),
    copyText: (text) => ipcRenderer.invoke('sync:copy-text', text),
  },
  comdirect: {
    status: () => ipcRenderer.invoke('comdirect:status'),
    saveCredentials: (credentials, masterPassword) =>
      ipcRenderer.invoke('comdirect:save-credentials', credentials, masterPassword),
    unlock: (masterPassword) => ipcRenderer.invoke('comdirect:unlock', masterPassword),
    clear: () => ipcRenderer.invoke('comdirect:clear'),
    startLogin: (login) => ipcRenderer.invoke('comdirect:start-login', login),
    confirmTan: (tan) => ipcRenderer.invoke('comdirect:confirm-tan', tan),
    cancelLogin: () => ipcRenderer.invoke('comdirect:cancel-login'),
    reconnect: (masterPassword) => ipcRenderer.invoke('comdirect:reconnect', masterPassword),
    forgetLogin: () => ipcRenderer.invoke('comdirect:forget-login'),
    fetchTransactions: (windowDays) => ipcRenderer.invoke('comdirect:fetch', windowDays),
    setBackground: (enabled) => ipcRenderer.invoke('comdirect:set-background', enabled),
  },
});

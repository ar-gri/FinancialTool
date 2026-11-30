const { app, BrowserWindow, ipcMain, safeStorage } = require('electron');
const path = require('path');
const { createStorage, createReceiptStore } = require('./electron/storage');
const { createSecretStore } = require('./electron/secrets');
const { createComdirectSession } = require('./electron/comdirect-session');
const { registerComdirectIpc } = require('./electron/comdirect-ipc');

// Placeholder until backlog #17 implements the comdirect HTTP calls.
const notImplemented = async () => {
  throw new Error('comdirect API not implemented');
};

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  win.loadFile(path.join(__dirname, 'dist', 'financial-tool', 'browser', 'index.html'));
}

app.whenReady().then(() => {
  const dataDir = app.getPath('userData');
  const storage = createStorage(path.join(dataDir, 'kakeibo.json'));
  const receipts = createReceiptStore(path.join(dataDir, 'receipts'));
  ipcMain.handle('store:load', () => storage.load());
  ipcMain.handle('store:save', (_event, data) => storage.save(data));
  ipcMain.handle('receipt:save', (_event, bytes, mimeType) => receipts.save(bytes, mimeType));
  const secrets = createSecretStore(path.join(dataDir, 'secrets.json'), safeStorage);
  const comdirect = createComdirectSession({
    secrets,
    client: { startLogin: notImplemented, completeLogin: notImplemented, refresh: notImplemented },
  });
  registerComdirectIpc(ipcMain, comdirect);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

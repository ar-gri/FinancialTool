const { app, BrowserWindow, ipcMain, safeStorage } = require('electron');
const path = require('path');
const { createStorage, createReceiptStore } = require('./electron/storage');
const { createSecretStore } = require('./electron/secrets');
const { createComdirectSession, CREDENTIALS_KEY } = require('./electron/comdirect-session');
const { createComdirectClient } = require('./electron/comdirect-client');
const { createComdirectSync } = require('./electron/comdirect-sync');
const { registerComdirectIpc } = require('./electron/comdirect-ipc');
const { webPreferences, hardenWindow } = require('./electron/window-security');

function createWindow() {
  const indexPath = path.join(__dirname, 'dist', 'financial-tool', 'browser', 'index.html');
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: webPreferences(path.join(__dirname, 'preload.js')),
  });
  hardenWindow(win, indexPath);
  win.loadFile(indexPath);
}

app.whenReady().then(() => {
  const dataDir = app.getPath('userData');
  const storage = createStorage(path.join(dataDir, 'kakeibo.json'));
  const receipts = createReceiptStore(path.join(dataDir, 'receipts'));
  ipcMain.handle('store:load', () => storage.load());
  ipcMain.handle('store:save', (_event, data) => storage.save(data));
  ipcMain.handle('receipt:save', (_event, bytes, mimeType) => receipts.save(bytes, mimeType));
  const secrets = createSecretStore(path.join(dataDir, 'secrets.json'), safeStorage);
  const client = createComdirectClient({
    readCredentials: async () => JSON.parse(await secrets.get(CREDENTIALS_KEY)),
  });
  const comdirect = createComdirectSession({ secrets, client });
  registerComdirectIpc(ipcMain, comdirect, createComdirectSync({ session: comdirect, client }));
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

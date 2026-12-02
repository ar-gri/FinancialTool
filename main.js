const { app, BrowserWindow, ipcMain, safeStorage } = require('electron');
const path = require('path');
const { createStorage, createReceiptStore } = require('./electron/storage');
const { createSecretStore } = require('./electron/secrets');
const { createAppReset } = require('./electron/app-reset');
const { createComdirectSession, CREDENTIALS_KEY } = require('./electron/comdirect-session');
const { createComdirectClient } = require('./electron/comdirect-client');
const { createComdirectSync } = require('./electron/comdirect-sync');
const { registerComdirectIpc } = require('./electron/comdirect-ipc');
const { createSyncSecrets } = require('./electron/sync-secrets');
const { registerSyncIpc } = require('./electron/sync-ipc');
const {
  webPreferences,
  hardenWindow,
  createSenderCheck,
  guardIpc,
} = require('./electron/window-security');

const INDEX_PATH = path.join(__dirname, 'dist', 'financial-tool', 'browser', 'index.html');

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: webPreferences(path.join(__dirname, 'preload.js')),
  });
  hardenWindow(win, INDEX_PATH);
  win.loadFile(INDEX_PATH);
}

app.whenReady().then(() => {
  const dataDir = app.getPath('userData');
  const storage = createStorage(path.join(dataDir, 'kakeibo.json'));
  const receipts = createReceiptStore(path.join(dataDir, 'receipts'));
  const isTrustedSender = createSenderCheck(INDEX_PATH);
  ipcMain.handle(
    'store:load',
    guardIpc(isTrustedSender, () => storage.load()),
  );
  ipcMain.handle(
    'store:save',
    guardIpc(isTrustedSender, (data) => storage.save(data)),
  );
  ipcMain.handle(
    'receipt:save',
    guardIpc(isTrustedSender, (bytes, mimeType) => receipts.save(bytes, mimeType)),
  );
  ipcMain.handle(
    'receipt:read',
    guardIpc(isTrustedSender, (value) => receipts.read(value)),
  );
  const secrets = createSecretStore(path.join(dataDir, 'secrets.json'), safeStorage);
  const client = createComdirectClient({
    readCredentials: async () => JSON.parse(await secrets.get(CREDENTIALS_KEY)),
  });
  const comdirect = createComdirectSession({ secrets, client });
  registerComdirectIpc(
    ipcMain,
    comdirect,
    createComdirectSync({ session: comdirect, client }),
    isTrustedSender,
  );
  const syncSecrets = createSyncSecrets(path.join(dataDir, 'sync-secrets.json'), safeStorage);
  registerSyncIpc(ipcMain, syncSecrets, fetch, (handler) => guardIpc(isTrustedSender, handler));
  const resetApp = createAppReset({
    session: comdirect,
    storage,
    receipts,
    sync: syncSecrets,
  });
  ipcMain.handle(
    'app:reset',
    guardIpc(isTrustedSender, () => resetApp()),
  );
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

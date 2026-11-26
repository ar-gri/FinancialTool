const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { createStorage } = require('./electron/storage');

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  win.loadFile(path.join(__dirname, 'dist', 'financial-tool', 'browser', 'index.html'));
}

app.whenReady().then(() => {
  const storage = createStorage(path.join(app.getPath('userData'), 'kakeibo.json'));
  ipcMain.handle('store:load', () => storage.load());
  ipcMain.handle('store:save', (_event, data) => storage.save(data));
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

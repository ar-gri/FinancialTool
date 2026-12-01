const { pathToFileURL } = require('node:url');

/**
 * Settings for the one window, set explicitly so a future Electron default cannot weaken them.
 * The renderer runs sandboxed with no Node access and talks to the main process only through the
 * preload bridge. DevTools stay off unless `KAKEIBO_DEVTOOLS=1` is set for debugging.
 */
function webPreferences(preload, env = process.env) {
  return {
    preload,
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
    devTools: env.KAKEIBO_DEVTOOLS === '1',
  };
}

/** True for the app's own page; a different hash (the router's route) still counts. */
function isAppUrl(url, appFileUrl) {
  try {
    const target = new URL(url);
    target.hash = '';
    const app = new URL(appFileUrl);
    app.hash = '';
    return target.href === app.href;
  } catch {
    return false;
  }
}

/**
 * The window shows only the local app: no new windows, no navigation away from it (a link or a
 * script cannot send the page to a web site that then sees the preload bridge), no permissions.
 */
function hardenWindow(win, indexPath) {
  const appFileUrl = pathToFileURL(indexPath).href;
  const contents = win.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const block = (event, url) => {
    if (!isAppUrl(url, appFileUrl)) event.preventDefault();
  };
  contents.on('will-navigate', block);
  contents.on('will-redirect', block);
  contents.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  contents.session.setPermissionCheckHandler(() => false);
}

module.exports = { webPreferences, hardenWindow, isAppUrl };

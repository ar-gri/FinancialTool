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

/**
 * True for the app's own page. A different hash (the router's route) still counts. After the
 * first route change the page URL is the folder (`.../browser/#/overview`), not `index.html`, so
 * the folder URL counts too.
 */
function isAppUrl(url, appFileUrl) {
  try {
    const target = new URL(url);
    const app = new URL(appFileUrl);
    if (target.protocol !== app.protocol || target.host !== app.host) return false;
    if (target.search !== '') return false;
    const folder = app.pathname.slice(0, app.pathname.lastIndexOf('/') + 1);
    return target.pathname === app.pathname || target.pathname === folder;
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

/**
 * Returns a check for IPC events: true only when the call comes from the top frame of the app's
 * own page. A frame or page that ended up elsewhere cannot use the bridge.
 */
function createSenderCheck(indexPath) {
  const appFileUrl = pathToFileURL(indexPath).href;
  return (event) => {
    const frame = event?.senderFrame;
    return Boolean(frame && frame === event.sender?.mainFrame && isAppUrl(frame.url, appFileUrl));
  };
}

/** Wraps an `ipcMain.handle` function so untrusted senders are refused before it runs. */
function guardIpc(isTrusted, handler) {
  return (event, ...args) => {
    if (!isTrusted(event)) throw new Error('IPC call from an untrusted sender');
    return handler(...args);
  };
}

module.exports = { webPreferences, hardenWindow, isAppUrl, createSenderCheck, guardIpc };

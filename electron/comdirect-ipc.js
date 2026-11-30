const { ComdirectError } = require('./comdirect-session');

/**
 * Exposes the session to the renderer. Handlers resolve to `{ ok: true, status }` or
 * `{ ok: false, code, message }`: Electron prefixes thrown errors with internal text, and only
 * the safe message of a ComdirectError may reach the UI. There is deliberately no handler that
 * returns credentials or tokens.
 */
function registerComdirectIpc(ipcMain, session) {
  const handle = (channel, action) =>
    ipcMain.handle(channel, async (_event, ...args) => {
      try {
        return { ok: true, status: await action(...args) };
      } catch (err) {
        if (err instanceof ComdirectError)
          return { ok: false, code: err.code, message: err.message };
        return { ok: false, code: 'UNEXPECTED', message: 'Something went wrong.' };
      }
    });

  handle('comdirect:status', () => session.status());
  handle('comdirect:save-credentials', (credentials) => session.saveCredentials(credentials));
  handle('comdirect:clear', () => session.clear());
  handle('comdirect:start-login', () => session.startLogin());
  handle('comdirect:confirm-tan', (tan) => session.confirmTan(tan));
  handle('comdirect:cancel-login', () => session.cancelLogin());
}

module.exports = { registerComdirectIpc };

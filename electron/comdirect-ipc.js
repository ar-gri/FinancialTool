const { ComdirectError } = require('./comdirect-session');

const SIGN_IN_CODES = ['SIGNED_OUT', 'SESSION_EXPIRED', 'LOCKED'];

/**
 * Exposes the session and the transaction fetch to the renderer. Handlers resolve to
 * `{ ok: true, status }` (fetch: `{ ok: true, rows, balanceCents }`) or
 * `{ ok: false, code, message }`: Electron prefixes thrown errors with internal text, and only
 * the safe message of a ComdirectError may reach the UI. There is deliberately no handler that
 * returns credentials or tokens. `isTrustedSender(event)` must accept only the app's own page;
 * every other sender gets `FORBIDDEN` and nothing runs.
 *
 * `hooks` lets the main process follow the session without reading the renderer: `onStatus`
 * gets every status a handler returns, `onBackground` gets the user's choice to keep running in the tray, `onSignInNeeded` runs when a fetch fails because only a
 * new TAN login or the master password helps. Neither receives secrets.
 */
function registerComdirectIpc(ipcMain, session, sync, isTrustedSender, hooks = {}) {
  const respond = (channel, action, wrap) =>
    ipcMain.handle(channel, async (event, ...args) => {
      if (!isTrustedSender(event)) {
        return { ok: false, code: 'FORBIDDEN', message: 'This request is not allowed.' };
      }
      try {
        return { ok: true, ...wrap(await action(...args)) };
      } catch (err) {
        if (err instanceof ComdirectError) {
          if (SIGN_IN_CODES.includes(err.code)) hooks.onSignInNeeded?.();
          return { ok: false, code: err.code, message: err.message };
        }
        return { ok: false, code: 'UNEXPECTED', message: 'Something went wrong.' };
      }
    });

  const handle = (channel, action) =>
    respond(channel, action, (status) => {
      hooks.onStatus?.(status);
      return { status };
    });

  // Only a boolean crosses; anything else counts as off.
  ipcMain.handle('comdirect:set-background', (event, enabled) => {
    if (isTrustedSender(event)) hooks.onBackground?.(enabled === true);
  });
  handle('comdirect:status', () => session.status());
  handle('comdirect:save-credentials', (credentials, masterPassword) =>
    session.saveCredentials(credentials, masterPassword),
  );
  handle('comdirect:unlock', (masterPassword) => session.unlock(masterPassword));
  handle('comdirect:clear', () => session.clear());
  handle('comdirect:start-login', (login) => session.startLogin(login));
  handle('comdirect:confirm-tan', (tan) => session.confirmTan(tan));
  handle('comdirect:cancel-login', () => session.cancelLogin());
  handle('comdirect:reconnect', (masterPassword) => session.reconnect(masterPassword));
  handle('comdirect:forget-login', () => session.forgetLogin());
  // Transactions, not secrets: the rows carry no tokens. Errors keep their fixed messages.
  respond(
    'comdirect:fetch',
    (windowDays) => sync.fetchTransactions(windowDays),
    ({ rows, balanceCents }) => ({ rows, balanceCents }),
  );
}

module.exports = { registerComdirectIpc };

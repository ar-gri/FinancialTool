/** Hosts the sync may call: Google's token endpoints and the Drive API. */
const ALLOWED_HOSTS = new Set(['oauth2.googleapis.com', 'www.googleapis.com']);
const TIMEOUT_MS = 30_000;

/** Pages the sync may open in the browser: Google's device login. */
const LOGIN_HOSTS = new Set(['www.google.com', 'accounts.google.com']);
const MAX_COPY_LENGTH = 200;

function isLoginUrl(value) {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      LOGIN_HOSTS.has(url.hostname) &&
      (url.pathname === '/device' || url.pathname.startsWith('/device/'))
    );
  } catch {
    return false;
  }
}

function isAllowedUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Lets the renderer reach Google without CORS and keeps its settings in the keychain-backed store.
 * `sync:fetch` refuses every URL outside the two Google hosts, so a compromised page cannot use it
 * as a general proxy. `sync:open-login` hands only Google's device login page to the browser.
 * `fetchImpl` and `host` (`openExternal`, `writeClipboard`) are injected for tests. Every handler
 * checks the sender first.
 */
function registerSyncIpc(ipcMain, secrets, fetchImpl, guard, host = {}) {
  ipcMain.handle(
    'sync:secret-get',
    guard((name) => secrets.get(name)),
  );
  ipcMain.handle(
    'sync:secret-set',
    guard((name, value) => secrets.set(name, value)),
  );
  ipcMain.handle(
    'sync:secret-remove',
    guard((name) => secrets.remove(name)),
  );
  ipcMain.handle(
    'sync:secret-clear',
    guard(() => secrets.clear()),
  );
  ipcMain.handle(
    'sync:open-login',
    guard(async (url) => {
      if (!isLoginUrl(url)) throw new Error('This address is not allowed to open');
      await host.openExternal(new URL(url).href);
    }),
  );
  ipcMain.handle(
    'sync:copy-text',
    guard((text) => {
      if (typeof text !== 'string' || text.length > MAX_COPY_LENGTH) {
        throw new Error('This text cannot be copied');
      }
      host.writeClipboard(text);
    }),
  );
  ipcMain.handle(
    'sync:fetch',
    guard(async (url, init = {}) => {
      if (!isAllowedUrl(url)) throw new Error('This address is not allowed for the sync');
      const response = await fetchImpl(url, {
        method: typeof init.method === 'string' ? init.method : 'GET',
        headers: init.headers && typeof init.headers === 'object' ? init.headers : {},
        body: typeof init.body === 'string' ? init.body : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return { ok: response.ok, status: response.status, text: await response.text() };
    }),
  );
}

module.exports = { registerSyncIpc, isAllowedUrl, isLoginUrl };

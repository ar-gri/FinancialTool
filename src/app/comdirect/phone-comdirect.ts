import {
  ComdirectBridge,
  ComdirectFetchResult,
  ComdirectResult,
  ComdirectStatus,
  SecretsApi,
} from './comdirect-bridge';
import { ComdirectClient, ComdirectHttpError } from './comdirect-client';
import { ComdirectError, createPhoneSession, SESSION_TOKEN, SessionSecrets } from './phone-session';

export const MAX_WINDOW_DAYS = 3650;
const DAY_MS = 86_400_000;

const isoDate = (ms: number) => {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * The comdirect bridge for the Android app: the session logic of the desktop main process
 * (`electron/comdirect-session.js`, `comdirect-sync.js`) running in the WebView, with secrets in
 * the Keystore and HTTP through the native client. Like the IPC handlers it resolves to
 * `{ ok, ... }` and lets only the fixed message of a `ComdirectError` through.
 */
export function createPhoneComdirect(deps: {
  secrets: SecretsApi & SessionSecrets;
  client: ComdirectClient;
  now?: () => number;
}): ComdirectBridge {
  const { secrets, client, now = Date.now } = deps;
  const session = createPhoneSession(deps);
  const inflight = new Map<number, Promise<ComdirectFetchResult>>();

  async function guard<T extends object>(
    action: () => Promise<T>,
  ): Promise<({ ok: true } & T) | { ok: false; code: string; message: string }> {
    try {
      return { ok: true, ...(await action()) };
    } catch (err) {
      if (err instanceof ComdirectError) {
        return { ok: false, code: err.code, message: err.message };
      }
      return { ok: false, code: 'UNEXPECTED', message: 'Something went wrong.' };
    }
  }

  const withStatus = (action: () => Promise<ComdirectStatus>) =>
    guard(async () => ({ status: await action() })) as Promise<ComdirectResult>;

  async function fetchRows(windowDays: number) {
    const accessToken = await session.getAccessToken();
    const cutoff = isoDate(now() - windowDays * DAY_MS);
    try {
      const accounts = await client.listAccounts(accessToken);
      const lists = [];
      for (const { accountId } of accounts) {
        lists.push(await client.listTransactions(accessToken, accountId, cutoff));
      }
      const known = accounts.map((a) => a.balanceCents).filter((c): c is number => c !== null);
      return {
        rows: lists.flat().filter((row) => row.bookingDate >= cutoff),
        balanceCents: known.length === 0 ? null : known.reduce((sum, c) => sum + c, 0),
      };
    } catch (err) {
      // The bank refused a token that looked valid: the session is over, only a new TAN helps.
      if (err instanceof ComdirectHttpError && err.status === 401) {
        await session.expire();
        throw new ComdirectError(
          'SESSION_EXPIRED',
          'The comdirect session expired. Sign in again with a TAN.',
        );
      }
      if (err instanceof ComdirectHttpError && err.transient) {
        throw new ComdirectError('REFRESH_UNAVAILABLE', 'comdirect could not be reached.');
      }
      throw new ComdirectError('SYNC_FAILED', 'Could not fetch transactions from comdirect.');
    }
  }

  return {
    usesMasterPassword: false,
    status: () => withStatus(() => session.status()),
    saveCredentials: (credentials, masterPassword) =>
      withStatus(async () => {
        for (const field of ['clientId', 'clientSecret'] as const) {
          if (typeof credentials?.[field] !== 'string' || credentials[field].trim() === '') {
            throw new ComdirectError('INVALID_CREDENTIALS', `Missing ${field}.`);
          }
        }
        const saved = await secrets.saveCredentials(
          { clientId: credentials.clientId.trim(), clientSecret: credentials.clientSecret.trim() },
          masterPassword,
        );
        if (!saved.ok)
          throw new ComdirectError(
            saved.code,
            'The login could not be saved in the phone keystore.',
          );
        // The tokens belong to the old client id; start signed out.
        session.reset(true);
        await secrets.removeToken(SESSION_TOKEN);
        return session.status();
      }),
    // The Keystore opens with the device lock; there is nothing to unlock.
    unlock: () => withStatus(() => session.status()),
    clear: () =>
      withStatus(async () => {
        await session.revokeQuietly();
        const cleared = await secrets.clear();
        session.reset();
        if (!cleared.ok)
          throw new ComdirectError(cleared.code, 'The stored login could not be removed.');
        return session.status();
      }),
    startLogin: (login) => withStatus(() => session.startLogin(login)),
    confirmTan: (tan) => withStatus(() => session.confirmTan(tan)),
    cancelLogin: () => withStatus(async () => session.cancelLogin()),
    reconnect: () => withStatus(() => session.reconnect()),
    forgetLogin: () => withStatus(() => session.forgetLogin()),
    fetchTransactions(windowDays) {
      if (!Number.isInteger(windowDays) || windowDays < 1 || windowDays > MAX_WINDOW_DAYS) {
        return Promise.resolve({
          ok: false,
          code: 'INVALID_WINDOW',
          message: `Choose 1 to ${MAX_WINDOW_DAYS} days.`,
        });
      }
      const running = inflight.get(windowDays);
      if (running) return running;
      const promise = guard(() => fetchRows(windowDays)) as Promise<ComdirectFetchResult>;
      const tracked = promise.finally(() => inflight.delete(windowDays));
      inflight.set(windowDays, tracked);
      return tracked;
    },
  };
}

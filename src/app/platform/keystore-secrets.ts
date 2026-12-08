import { ComdirectCredentials, ComdirectResult, SecretsApi } from '../comdirect/comdirect-bridge';
import { SyncSecrets } from '../sync/sync-platform';

/** The parts of `capacitor-secure-storage-plugin` used here. It keeps values in the Android Keystore or the iOS Keychain. */
export interface SecureStoragePlugin {
  /** Rejects when the key does not exist. */
  get(options: { key: string }): Promise<{ value: string }>;
  set(options: { key: string; value: string }): Promise<unknown>;
  remove(options: { key: string }): Promise<unknown>;
  keys(): Promise<{ value: string[] }>;
}

/** Every comdirect secret lives under this prefix, so `clear` can remove them all, tokens included. */
export const COMDIRECT_PREFIX = 'comdirect.';
const CREDENTIALS_KEY = `${COMDIRECT_PREFIX}credentials`;
const TOKEN_PREFIX = `${COMDIRECT_PREFIX}token.`;
/** Zugangsnummer and PIN, written only when the user chose to remember them. */
const LOGIN_KEY = `${COMDIRECT_PREFIX}login`;

/** Every sync secret lives under this prefix, so `clear` removes them all and nothing else. */
export const SYNC_PREFIX = 'sync.';

/** The sync secrets (Google client, passphrase, refresh token) in the platform keystore. */
export function createSyncSecrets(plugin: SecureStoragePlugin): SyncSecrets {
  return {
    async get(name) {
      const { value: keys } = await plugin.keys();
      if (!keys.includes(SYNC_PREFIX + name)) return null;
      return (await plugin.get({ key: SYNC_PREFIX + name })).value;
    },
    async set(name, value) {
      await plugin.set({ key: SYNC_PREFIX + name, value });
    },
    async remove(name) {
      const { value: keys } = await plugin.keys();
      if (keys.includes(SYNC_PREFIX + name)) await plugin.remove({ key: SYNC_PREFIX + name });
    },
    async clear() {
      const { value: keys } = await plugin.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith(SYNC_PREFIX)).map((key) => plugin.remove({ key })),
      );
    },
  };
}

/** The comdirect secrets on a phone; `SecretsApi` plus what the sync will need later. */
export interface KeystoreSecrets extends SecretsApi {
  readCredentials(): Promise<ComdirectCredentials | null>;
  /** For session tokens (e.g. `access`, `refresh`); removed by `clear` like the credentials. */
  saveToken(name: string, value: string): Promise<void>;
  readToken(name: string): Promise<string | null>;
  removeToken(name: string): Promise<void>;
  /** The remembered Zugangsnummer and PIN, or null when the user did not ask for it. */
  readLogin(): Promise<{ username: string; password: string } | null>;
  saveLogin(login: { username: string; password: string }): Promise<void>;
  removeLogin(): Promise<void>;
}

/**
 * Comdirect secrets in the platform keystore. The keystore is unlocked by the device lock, so
 * the master password of the desktop vault is not used: `saveCredentials` and `unlock` ignore it.
 * Nothing goes to `localStorage` or the data file.
 */
export function createKeystoreSecrets(plugin: SecureStoragePlugin): KeystoreSecrets {
  async function read(key: string): Promise<string | null> {
    // The plugin rejects for a missing key, so check the list first.
    const { value: keys } = await plugin.keys();
    if (!keys.includes(key)) return null;
    return (await plugin.get({ key })).value;
  }

  async function readCredentials(): Promise<ComdirectCredentials | null> {
    const text = await read(CREDENTIALS_KEY);
    if (text === null) return null;
    try {
      const data = JSON.parse(text);
      return typeof data?.clientId === 'string' && typeof data?.clientSecret === 'string'
        ? { clientId: data.clientId, clientSecret: data.clientSecret }
        : null;
    } catch {
      return null;
    }
  }

  async function status(): Promise<ComdirectResult> {
    const state = (await readCredentials()) ? 'signed-out' : 'no-credentials';
    return { ok: true, status: { state } };
  }

  async function guarded(action: () => Promise<ComdirectResult>): Promise<ComdirectResult> {
    try {
      return await action();
    } catch (err) {
      return {
        ok: false,
        code: 'KEYSTORE_ERROR',
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return {
    readCredentials,
    async saveToken(name, value) {
      await plugin.set({ key: TOKEN_PREFIX + name, value });
    },
    readToken: (name) => read(TOKEN_PREFIX + name),
    async readLogin() {
      const text = await read(LOGIN_KEY);
      if (text === null) return null;
      try {
        const data = JSON.parse(text);
        return typeof data?.username === 'string' &&
          data.username !== '' &&
          typeof data?.password === 'string' &&
          data.password !== ''
          ? { username: data.username, password: data.password }
          : null;
      } catch {
        return null;
      }
    },
    async saveLogin({ username, password }) {
      await plugin.set({ key: LOGIN_KEY, value: JSON.stringify({ username, password }) });
    },
    async removeLogin() {
      const { value: keys } = await plugin.keys();
      if (keys.includes(LOGIN_KEY)) await plugin.remove({ key: LOGIN_KEY });
    },
    async removeToken(name) {
      const { value: keys } = await plugin.keys();
      if (keys.includes(TOKEN_PREFIX + name)) await plugin.remove({ key: TOKEN_PREFIX + name });
    },
    saveCredentials: (credentials) =>
      guarded(async () => {
        const { clientId, clientSecret } = credentials;
        await plugin.set({
          key: CREDENTIALS_KEY,
          value: JSON.stringify({ clientId, clientSecret }),
        });
        return status();
      }),
    unlock: () => guarded(status),
    clear: () =>
      guarded(async () => {
        const { value: keys } = await plugin.keys();
        await Promise.all(
          keys
            .filter((key) => key.startsWith(COMDIRECT_PREFIX))
            .map((key) => plugin.remove({ key })),
        );
        return { ok: true, status: { state: 'no-credentials' } };
      }),
  };
}

interface CapacitorGlobal {
  nativePromise?: (plugin: string, method: string, options: object) => Promise<unknown>;
}

/**
 * The native plugin through `Capacitor.nativePromise`, as `capacitor-bridge.ts` does for the
 * filesystem. The package is installed in `mobile/` only, so the Angular build never imports it.
 */
export function nativeSecureStorage(win: object): SecureStoragePlugin | null {
  const capacitor = (win as { Capacitor?: CapacitorGlobal }).Capacitor;
  const call = capacitor?.nativePromise;
  if (!call) return null;
  const method = (name: string) => (options?: object) =>
    call.call(capacitor, 'SecureStoragePlugin', name, options ?? {});
  return {
    get: method('get'),
    set: method('set'),
    remove: method('remove'),
    keys: method('keys'),
  } as SecureStoragePlugin;
}

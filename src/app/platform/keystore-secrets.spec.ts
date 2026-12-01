import { describe, expect, it } from 'vitest';
import { createStorageBridge } from '../data/storage';
import {
  createKeystoreSecrets,
  nativeSecureStorage,
  SecureStoragePlugin,
} from './keystore-secrets';

/** Mimics the plugin, including the rejection for a missing key. */
function fakePlugin(entries = new Map<string, string>()) {
  const plugin: SecureStoragePlugin = {
    async get({ key }) {
      if (!entries.has(key)) throw new Error('Item with given key does not exist');
      return { value: entries.get(key)! };
    },
    async set({ key, value }) {
      entries.set(key, value);
      return { value: true };
    },
    async remove({ key }) {
      entries.delete(key);
      return { value: true };
    },
    async keys() {
      return { value: [...entries.keys()] };
    },
  };
  return { plugin, entries };
}

const credentials = { clientId: 'id-1', clientSecret: 'secret-1' };

describe('createKeystoreSecrets', () => {
  it('stores credentials in the keystore and reads them back', async () => {
    const { plugin } = fakePlugin();
    const secrets = createKeystoreSecrets(plugin);
    const result = await secrets.saveCredentials(credentials, 'ignored');
    expect(result).toEqual({ ok: true, status: { state: 'signed-out' } });
    expect(await secrets.readCredentials()).toEqual(credentials);
  });

  it('returns null without credentials', async () => {
    const secrets = createKeystoreSecrets(fakePlugin().plugin);
    expect(await secrets.readCredentials()).toBeNull();
    expect(await secrets.unlock('ignored')).toEqual({
      ok: true,
      status: { state: 'no-credentials' },
    });
  });

  it('returns null for a corrupt entry', async () => {
    const { plugin } = fakePlugin(new Map([['comdirect.credentials', 'not json']]));
    expect(await createKeystoreSecrets(plugin).readCredentials()).toBeNull();
  });

  it('stores tokens and reads them back', async () => {
    const secrets = createKeystoreSecrets(fakePlugin().plugin);
    await secrets.saveToken('access', 'abc');
    expect(await secrets.readToken('access')).toBe('abc');
    expect(await secrets.readToken('refresh')).toBeNull();
  });

  it('clear removes credentials and tokens but leaves other keys', async () => {
    const { plugin, entries } = fakePlugin(new Map([['other.key', 'keep']]));
    const secrets = createKeystoreSecrets(plugin);
    await secrets.saveCredentials(credentials, 'ignored');
    await secrets.saveToken('access', 'abc');
    expect(await secrets.clear()).toEqual({ ok: true, status: { state: 'no-credentials' } });
    expect([...entries.keys()]).toEqual(['other.key']);
    expect(await secrets.readCredentials()).toBeNull();
  });

  it('reports a keystore failure as a result instead of throwing', async () => {
    const { plugin } = fakePlugin();
    plugin.set = async () => {
      throw new Error('Keystore locked');
    };
    const result = await createKeystoreSecrets(plugin).saveCredentials(credentials, 'x');
    expect(result).toEqual({ ok: false, code: 'KEYSTORE_ERROR', message: 'Keystore locked' });
  });
});

describe('nativeSecureStorage', () => {
  it('asks the Capacitor global for the plugin', () => {
    const plugin = fakePlugin().plugin;
    const win = {
      Capacitor: {
        registerPlugin: (name: string) => (name === 'SecureStoragePlugin' ? plugin : null),
      },
    };
    expect(nativeSecureStorage(win)).toBe(plugin);
  });

  it('returns null without Capacitor', () => {
    expect(nativeSecureStorage({})).toBeNull();
  });
});

describe('createStorageBridge on Capacitor', () => {
  function setup() {
    const local = new Map<string, string>();
    const { plugin, entries } = fakePlugin();
    const win = {
      Capacitor: { isNativePlatform: () => true, registerPlugin: () => plugin },
      localStorage: {
        getItem: (k: string) => local.get(k) ?? null,
        setItem: (k: string, v: string) => void local.set(k, v),
        removeItem: (k: string) => void local.delete(k),
      },
    };
    return { bridge: createStorageBridge(win as never), local, entries };
  }

  it('never writes secrets to localStorage', async () => {
    const { bridge, local, entries } = setup();
    await bridge.secrets!.saveCredentials(credentials, 'x');
    await bridge.save({ version: 1 } as never);
    expect(entries.size).toBe(1);
    expect([...local.values()].join()).not.toContain('secret-1');
  });

  it('reset removes the data and the secrets', async () => {
    const { bridge, local, entries } = setup();
    await bridge.secrets!.saveCredentials(credentials, 'x');
    await bridge.save({ version: 1 } as never);
    await bridge.reset!();
    expect(local.size).toBe(0);
    expect(entries.size).toBe(0);
  });

  it('reset rejects when the keystore cannot be cleared', async () => {
    const failing = {
      Capacitor: {
        isNativePlatform: () => true,
        registerPlugin: () => ({
          keys: async () => {
            throw new Error('Keystore locked');
          },
        }),
      },
      localStorage: { removeItem: () => {} },
    };
    await expect(createStorageBridge(failing as never).reset!()).rejects.toThrow('Keystore locked');
  });

  it('has no secrets without the plugin', () => {
    const win = { Capacitor: { isNativePlatform: () => true }, localStorage: {} };
    expect(createStorageBridge(win as never).secrets).toBeUndefined();
  });
});

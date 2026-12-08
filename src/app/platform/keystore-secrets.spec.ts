import { describe, expect, it } from 'vitest';
import { createStorageBridge } from '../data/storage';
import {
  createKeystoreSecrets,
  createSyncSecrets,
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

/** A `Capacitor.nativePromise` that serves the keystore plugin and records Filesystem calls. */
function fakeNative(plugin: SecureStoragePlugin) {
  const filesystem: { method: string; options: Record<string, unknown> }[] = [];
  const nativePromise = async (name: string, method: string, options: Record<string, unknown>) => {
    if (name === 'Filesystem') {
      filesystem.push({ method, options });
      return method === 'readdir' ? { files: [] } : {};
    }
    expect(name).toBe('SecureStoragePlugin');
    return (plugin as never as Record<string, (o: object) => Promise<unknown>>)[method](options);
  };
  return { nativePromise, filesystem };
}

describe('nativeSecureStorage', () => {
  it('calls the plugin through Capacitor.nativePromise', async () => {
    const { plugin, entries } = fakePlugin();
    const { nativePromise } = fakeNative(plugin);
    const native = nativeSecureStorage({ Capacitor: { nativePromise } })!;
    await native.set({ key: 'a', value: 'b' });
    expect(entries.get('a')).toBe('b');
    expect(await native.keys()).toEqual({ value: ['a'] });
  });

  it('returns null without Capacitor', () => {
    expect(nativeSecureStorage({})).toBeNull();
  });
});

describe('removeToken', () => {
  it('removes one token and ignores a missing one', async () => {
    const { plugin, entries } = fakePlugin();
    const secrets = createKeystoreSecrets(plugin);
    await secrets.saveToken('session', 'x');
    await secrets.removeToken('session');
    await secrets.removeToken('session');
    expect(entries.size).toBe(0);
  });
});

describe('remembered login', () => {
  it('round-trips, ignores damaged data and is removed by clear', async () => {
    const { plugin, entries } = fakePlugin();
    const secrets = createKeystoreSecrets(plugin);
    expect(await secrets.readLogin()).toBeNull();
    await secrets.saveLogin({ username: 'u', password: 'p' });
    expect(await secrets.readLogin()).toEqual({ username: 'u', password: 'p' });
    entries.set('comdirect.login', '{"username":"u"}');
    expect(await secrets.readLogin()).toBeNull();
    await secrets.saveLogin({ username: 'u', password: 'p' });
    await secrets.removeLogin();
    await secrets.removeLogin();
    expect(entries.size).toBe(0);
    await secrets.saveLogin({ username: 'u', password: 'p' });
    await secrets.clear();
    expect(entries.size).toBe(0);
  });
});

describe('createStorageBridge on Capacitor', () => {
  function setup() {
    const { plugin, entries } = fakePlugin();
    const { nativePromise, filesystem } = fakeNative(plugin);
    const win = {
      Capacitor: { isNativePlatform: () => true, nativePromise },
      localStorage: {},
    };
    return { bridge: createStorageBridge(win as never), entries, filesystem };
  }

  it('never writes secrets to the data file', async () => {
    const { bridge, entries, filesystem } = setup();
    await bridge.secrets!.saveCredentials(credentials, 'x');
    await bridge.save({ version: 1 } as never);
    expect(entries.size).toBe(1);
    const written = filesystem.filter((c) => c.method === 'writeFile');
    expect(written.length).toBeGreaterThan(0);
    expect(JSON.stringify(written)).not.toContain('secret-1');
  });

  it('offers the comdirect bridge, which keeps its login in the keystore', async () => {
    const { bridge, entries } = setup();
    expect(bridge.comdirect?.usesMasterPassword).toBe(false);
    await bridge.comdirect!.saveCredentials(credentials, '');
    expect([...entries.keys()]).toEqual(['comdirect.credentials']);
  });

  it('offers the sync platform and clears its secrets on reset, leaving other keys', async () => {
    const { bridge, entries } = setup();
    await bridge.sync!.secrets.set('passphrase', 'pw');
    expect([...entries.keys()]).toEqual(['sync.passphrase']);
    await bridge.reset!();
    expect(entries.size).toBe(0);
  });

  it('offers the receipt camera', () => {
    expect(setup().bridge.camera).toBeDefined();
  });

  it('reset removes the data and the secrets', async () => {
    const { bridge, entries, filesystem } = setup();
    await bridge.secrets!.saveCredentials(credentials, 'x');
    await bridge.reset!();
    expect(filesystem.some((c) => c.method === 'readdir')).toBe(true);
    expect(entries.size).toBe(0);
  });

  it('reset rejects when the keystore cannot be cleared', async () => {
    const { plugin } = fakePlugin();
    plugin.keys = async () => {
      throw new Error('Keystore locked');
    };
    const { nativePromise } = fakeNative(plugin);
    const win = { Capacitor: { isNativePlatform: () => true, nativePromise }, localStorage: {} };
    await expect(createStorageBridge(win as never).reset!()).rejects.toThrow('Keystore locked');
  });
});

describe('sync secrets', () => {
  it('keeps values under the sync prefix and clears only those', async () => {
    const entries = new Map<string, string>([['comdirect.credentials', 'x']]);
    const secrets = createSyncSecrets(fakePlugin(entries).plugin);
    await secrets.set('passphrase', 'pw');
    expect(entries.get('sync.passphrase')).toBe('pw');
    expect(await secrets.get('passphrase')).toBe('pw');
    expect(await secrets.get('missing')).toBeNull();
    await secrets.clear();
    expect([...entries.keys()]).toEqual(['comdirect.credentials']);
  });
});

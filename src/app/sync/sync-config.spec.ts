import { describe, expect, it } from 'vitest';
import { createSyncConfig, EMPTY_SYNC_SETTINGS } from './sync-config';
import { SyncSecrets } from './sync-platform';

function memorySecrets(): SyncSecrets & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    async get(name) {
      return entries.get(name) ?? null;
    },
    async set(name, value) {
      entries.set(name, value);
    },
    async remove(name) {
      entries.delete(name);
    },
    async clear() {
      entries.clear();
    },
  };
}

describe('sync config', () => {
  it('starts switched off and empty', async () => {
    expect(await createSyncConfig(memorySecrets()).load()).toEqual(EMPTY_SYNC_SETTINGS);
  });

  it('stores what the user entered, trimmed', async () => {
    const config = createSyncConfig(memorySecrets());
    await config.save({ enabled: true, clientId: ' id ', clientSecret: 's', passphrase: 'pw' });
    expect(await config.load()).toEqual({
      enabled: true,
      clientId: 'id',
      clientSecret: 's',
      passphrase: 'pw',
      refreshToken: null,
    });
  });

  it('keeps fields that a save does not mention', async () => {
    const config = createSyncConfig(memorySecrets());
    await config.save({ clientId: 'id', refreshToken: 'r' });
    await config.save({ passphrase: 'pw' });
    expect(await config.load()).toMatchObject({
      clientId: 'id',
      refreshToken: 'r',
      passphrase: 'pw',
    });
  });

  it('removes the login when the token is set to null', async () => {
    const secrets = memorySecrets();
    const config = createSyncConfig(secrets);
    await config.save({ refreshToken: 'r' });
    await config.save({ refreshToken: null });
    expect(secrets.entries.has('refreshToken')).toBe(false);
  });

  it('clears everything', async () => {
    const config = createSyncConfig(memorySecrets());
    await config.save({ enabled: true, clientId: 'id' });
    await config.clear();
    expect(await config.load()).toEqual(EMPTY_SYNC_SETTINGS);
  });
});

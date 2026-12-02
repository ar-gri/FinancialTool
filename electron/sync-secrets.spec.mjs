import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it } from 'vitest';

const { createSyncSecrets } = createRequire(import.meta.url)('./sync-secrets.js');

function fakeSafeStorage({ available = true, backend = 'gnome_libsecret' } = {}) {
  return {
    isEncryptionAvailable: () => available,
    getSelectedStorageBackend: () => backend,
    encryptString: (text) => Buffer.from(`enc:${[...text].reverse().join('')}`),
    decryptString: (buffer) => {
      const text = buffer.toString();
      if (!text.startsWith('enc:')) throw new Error('bad ciphertext');
      return [...text.slice(4)].reverse().join('');
    },
  };
}

let file;
beforeEach(async () => {
  file = join(await mkdtemp(join(tmpdir(), 'kakeibo-sync-')), 'sync-secrets.json');
});

describe('sync secrets', () => {
  it('stores and reads values, and answers null for a missing one', async () => {
    const secrets = createSyncSecrets(file, fakeSafeStorage());
    expect(await secrets.get('passphrase')).toBeNull();
    await secrets.set('passphrase', 'pw');
    await secrets.set('clientId', 'id');
    expect(await secrets.get('passphrase')).toBe('pw');
    await secrets.remove('passphrase');
    expect(await secrets.get('passphrase')).toBeNull();
    expect(await secrets.get('clientId')).toBe('id');
  });

  it('writes only ciphertext to disk', async () => {
    const secrets = createSyncSecrets(file, fakeSafeStorage());
    await secrets.set('passphrase', 'plain-secret-value');
    expect(await readFile(file, 'utf8')).not.toContain('plain-secret-value');
  });

  it('refuses to write without a usable keychain, instead of using plain text', async () => {
    for (const store of [
      fakeSafeStorage({ available: false }),
      fakeSafeStorage({ backend: 'basic_text' }),
    ]) {
      await expect(createSyncSecrets(file, store).set('passphrase', 'pw')).rejects.toThrow(
        'keychain',
      );
    }
  });

  it('accepts only the known names', async () => {
    const secrets = createSyncSecrets(file, fakeSafeStorage());
    expect(() => secrets.get('../x')).toThrow('Unknown');
    expect(() => secrets.set('other', 'v')).toThrow('Unknown');
  });

  it('keeps concurrent writes', async () => {
    const secrets = createSyncSecrets(file, fakeSafeStorage());
    await Promise.all([secrets.set('clientId', 'a'), secrets.set('clientSecret', 'b')]);
    expect(await secrets.get('clientId')).toBe('a');
    expect(await secrets.get('clientSecret')).toBe('b');
  });

  it('clears everything and treats an unreadable file as empty', async () => {
    const secrets = createSyncSecrets(file, fakeSafeStorage());
    await secrets.set('clientId', 'a');
    await secrets.clear();
    expect(await secrets.get('clientId')).toBeNull();
    await secrets.set('clientId', 'a');
    expect(
      await createSyncSecrets(file, {
        ...fakeSafeStorage(),
        decryptString: () => {
          throw new Error('x');
        },
      }).get('clientId'),
    ).toBeNull();
  });
});

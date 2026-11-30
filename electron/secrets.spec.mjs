import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it } from 'vitest';

const { createSecretStore } = createRequire(import.meta.url)('./secrets.js');

/** Reversible stand-in for the keychain: the stored bytes differ from the plain text. */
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
  file = join(await mkdtemp(join(tmpdir(), 'kakeibo-secrets-')), 'secrets.json');
});

describe('secret store', () => {
  it('round-trips a secret and keeps the plain text off the disk', async () => {
    const store = createSecretStore(file, fakeSafeStorage());
    await store.set('refresh', 'tok-123');
    expect(await store.get('refresh')).toBe('tok-123');
    expect(await readFile(file, 'utf8')).not.toContain('tok-123');
  });

  it('returns null for a missing key and after removal', async () => {
    const store = createSecretStore(file, fakeSafeStorage());
    expect(await store.get('x')).toBeNull();
    await store.set('x', 'v');
    await store.remove('x');
    expect(await store.get('x')).toBeNull();
  });

  it('refuses to write when the keychain is unavailable', async () => {
    const store = createSecretStore(file, fakeSafeStorage({ available: false }));
    await expect(store.set('x', 'v')).rejects.toThrow(/keychain/);
    expect(store.available()).toBe(false);
  });

  it('refuses the Linux plain-text backend', async () => {
    const store = createSecretStore(file, fakeSafeStorage({ backend: 'basic_text' }));
    expect(store.available()).toBe(false);
    await expect(store.set('x', 'v')).rejects.toThrow(/keychain/);
  });

  it('keeps all values when writes overlap', async () => {
    const store = createSecretStore(file, fakeSafeStorage());
    await Promise.all([store.set('a', '1'), store.set('b', '2'), store.set('c', '3')]);
    expect([await store.get('a'), await store.get('b'), await store.get('c')]).toEqual([
      '1',
      '2',
      '3',
    ]);
  });

  it('treats an undecryptable entry as not stored', async () => {
    const store = createSecretStore(file, fakeSafeStorage());
    await store.set('x', 'v');
    const other = {
      ...fakeSafeStorage(),
      decryptString: () => {
        throw new Error('nope');
      },
    };
    expect(await createSecretStore(file, other).get('x')).toBeNull();
  });

  it('rejects empty keys and non-string values', async () => {
    const store = createSecretStore(file, fakeSafeStorage());
    await expect(store.set('', 'v')).rejects.toThrow();
    await expect(store.set('x', 1)).rejects.toThrow();
  });
});

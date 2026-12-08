import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it } from 'vitest';

const { createSecretStore } = createRequire(import.meta.url)('./secrets.js');

const PASSWORD = 'a long master password';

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

async function unlockedStore(safeStorage = fakeSafeStorage()) {
  const store = createSecretStore(file, safeStorage);
  await store.initVault(PASSWORD);
  return store;
}

describe('secret store', () => {
  it('round-trips a secret and keeps the plain text off the disk', async () => {
    const store = await unlockedStore();
    await store.set('refresh', 'tok-123');
    expect(await store.get('refresh')).toBe('tok-123');
    expect(await readFile(file, 'utf8')).not.toContain('tok-123');
  });

  it('returns null for a missing key and after removal', async () => {
    const store = await unlockedStore();
    expect(await store.get('x')).toBeNull();
    await store.set('x', 'v');
    await store.remove('x');
    expect(await store.get('x')).toBeNull();
  });

  it('refuses to write when the keychain is unavailable', async () => {
    const store = createSecretStore(file, fakeSafeStorage({ available: false }));
    await expect(store.initVault(PASSWORD)).rejects.toThrow(/keychain/);
    expect(store.available()).toBe(false);
  });

  it('refuses the Linux plain-text backend', async () => {
    const store = createSecretStore(file, fakeSafeStorage({ backend: 'basic_text' }));
    expect(store.available()).toBe(false);
    await expect(store.initVault(PASSWORD)).rejects.toThrow(/keychain/);
  });

  it('keeps all values when writes overlap', async () => {
    const store = await unlockedStore();
    await Promise.all([store.set('a', '1'), store.set('b', '2'), store.set('c', '3')]);
    expect([await store.get('a'), await store.get('b'), await store.get('c')]).toEqual([
      '1',
      '2',
      '3',
    ]);
  });

  it('rejects empty keys and non-string values', async () => {
    const store = await unlockedStore();
    await expect(store.set('', 'v')).rejects.toThrow();
    await expect(store.set('x', 1)).rejects.toThrow();
  });
});

describe('master password', () => {
  it('starts without a vault and creates one unlocked', async () => {
    const store = createSecretStore(file, fakeSafeStorage());
    expect(await store.hasVault()).toBe(false);
    expect(store.isUnlocked()).toBe(false);
    await store.initVault(PASSWORD);
    expect(await store.hasVault()).toBe(true);
    expect(store.isUnlocked()).toBe(true);
  });

  it('rejects a password shorter than 12 characters and creates no file', async () => {
    const store = createSecretStore(file, fakeSafeStorage());
    await expect(store.initVault('short-one')).rejects.toMatchObject({ code: 'WEAK_PASSWORD' });
    await expect(store.initVault(undefined)).rejects.toMatchObject({ code: 'WEAK_PASSWORD' });
    expect(await store.hasVault()).toBe(false);
  });

  it('refuses to create a second vault over an existing one', async () => {
    const store = await unlockedStore();
    await store.set('x', 'keep');
    await expect(store.initVault('another long password')).rejects.toThrow(/already exists/);
    expect(await store.get('x')).toBe('keep');
  });

  it('is locked after a restart and the right password unlocks it', async () => {
    const first = await unlockedStore();
    await first.set('x', 'v');
    const second = createSecretStore(file, fakeSafeStorage());
    expect(await second.hasVault()).toBe(true);
    expect(second.isUnlocked()).toBe(false);
    await expect(second.get('x')).rejects.toMatchObject({ code: 'LOCKED' });
    await expect(second.set('y', 'v')).rejects.toMatchObject({ code: 'LOCKED' });
    await second.unlock(PASSWORD);
    expect(await second.get('x')).toBe('v');
  });

  it('rejects a wrong password and leaves the file byte for byte unchanged', async () => {
    const first = await unlockedStore();
    await first.set('x', 'v');
    const before = await readFile(file, 'utf8');
    const second = createSecretStore(file, fakeSafeStorage());
    await expect(second.unlock('not the password!')).rejects.toMatchObject({
      code: 'WRONG_PASSWORD',
    });
    await expect(second.unlock('')).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
    expect(second.isUnlocked()).toBe(false);
    expect(await readFile(file, 'utf8')).toBe(before);
    await second.unlock(PASSWORD);
    expect(await second.get('x')).toBe('v');
  });

  it('keeps the previous key when a later unlock fails', async () => {
    const store = await unlockedStore();
    await store.set('x', 'v');
    await expect(store.unlock('wrong wrong wrong')).rejects.toMatchObject({
      code: 'WRONG_PASSWORD',
    });
    expect(store.isUnlocked()).toBe(true);
    expect(await store.get('x')).toBe('v');
  });

  it('locks again on request', async () => {
    const store = await unlockedStore();
    store.lock();
    expect(store.isUnlocked()).toBe(false);
    await expect(store.get('x')).rejects.toMatchObject({ code: 'LOCKED' });
  });

  it('needs both layers: the file without the keychain or the password is useless', async () => {
    const first = await unlockedStore();
    await first.set('x', 'v');
    const otherKeychain = {
      ...fakeSafeStorage(),
      decryptString: () => {
        throw new Error('keychain key changed');
      },
    };
    await expect(createSecretStore(file, otherKeychain).unlock(PASSWORD)).rejects.toThrow();
    const raw = JSON.parse(await readFile(file, 'utf8'));
    expect(JSON.stringify(raw)).not.toContain(PASSWORD);
    expect(Object.keys(raw)).toEqual(['version', 'salt', 'kdf', 'verifier', 'entries']);
    expect(raw.kdf).toEqual({ algorithm: 'scrypt', N: 2 ** 17, r: 8, p: 1 });
  });

  it('unlocks with the parameters stored in the file, not the current defaults', async () => {
    const first = await unlockedStore();
    await first.set('x', 'v');
    const raw = JSON.parse(await readFile(file, 'utf8'));
    // Re-create the vault with cheaper parameters, as an older app version might have.
    const cheap = { algorithm: 'scrypt', N: 2 ** 14, r: 8, p: 1 };
    const { deriveKey, newSalt, encrypt } = createRequire(import.meta.url)('./vault.js');
    const salt = newSalt();
    const key = await deriveKey(PASSWORD, salt, cheap);
    const seal = (text) =>
      Buffer.from(fakeSafeStorage().encryptString(encrypt(key, text))).toString('base64');
    await writeFile(
      file,
      JSON.stringify({
        ...raw,
        salt: salt.toString('base64'),
        kdf: cheap,
        verifier: seal('kakeibo-vault-v2'),
        version: 2,
        entries: { x: seal('legacy') },
      }),
    );
    const second = createSecretStore(file, fakeSafeStorage());
    await second.unlock(PASSWORD);
    expect(await second.get('x')).toBe('legacy');
    expect(JSON.parse(await readFile(file, 'utf8')).version).toBe(3);
  });

  it('upgrades a version 2 vault once and reads it again after a restart', async () => {
    const { deriveKey, encrypt } = createRequire(import.meta.url)('./vault.js');
    const store = await unlockedStore();
    await store.set('x', 'v');
    const raw = JSON.parse(await readFile(file, 'utf8'));
    const key = await deriveKey(PASSWORD, Buffer.from(raw.salt, 'base64'), raw.kdf);
    const seal = (text) => fakeSafeStorage().encryptString(encrypt(key, text)).toString('base64');
    await writeFile(
      file,
      JSON.stringify({
        ...raw,
        version: 2,
        verifier: seal('kakeibo-vault-v2'),
        entries: { x: seal('old') },
      }),
    );
    const second = createSecretStore(file, fakeSafeStorage());
    await second.unlock(PASSWORD);
    const third = createSecretStore(file, fakeSafeStorage());
    await third.unlock(PASSWORD);
    expect(await third.get('x')).toBe('old');
  });

  it('leaves the old file untouched and stays locked when the upgrade cannot be written', async () => {
    const { deriveKey, encrypt } = createRequire(import.meta.url)('./vault.js');
    const store = await unlockedStore();
    const raw = JSON.parse(await readFile(file, 'utf8'));
    const key = await deriveKey(PASSWORD, Buffer.from(raw.salt, 'base64'), raw.kdf);
    const seal = (text) => fakeSafeStorage().encryptString(encrypt(key, text)).toString('base64');
    const legacy = JSON.stringify({
      ...raw,
      version: 2,
      verifier: seal('kakeibo-vault-v2'),
      entries: { x: seal('old') },
    });
    await writeFile(file, legacy);
    // A directory in the place of the temp file makes the write fail.
    const { mkdir } = await import('node:fs/promises');
    await mkdir(`${file}.tmp`);
    const second = createSecretStore(file, fakeSafeStorage());
    await expect(second.unlock(PASSWORD)).rejects.toThrow();
    expect(second.isUnlocked()).toBe(false);
    expect(await readFile(file, 'utf8')).toBe(legacy);
    expect(store.isUnlocked()).toBe(true);
  });

  it('keeps an entry that does not decrypt during the upgrade instead of dropping it', async () => {
    const { deriveKey, encrypt } = createRequire(import.meta.url)('./vault.js');
    const store = await unlockedStore();
    const raw = JSON.parse(await readFile(file, 'utf8'));
    const key = await deriveKey(PASSWORD, Buffer.from(raw.salt, 'base64'), raw.kdf);
    const seal = (text) => fakeSafeStorage().encryptString(encrypt(key, text)).toString('base64');
    const damaged = Buffer.from('enc:not-a-real-entry').toString('base64');
    await writeFile(
      file,
      JSON.stringify({
        ...raw,
        version: 2,
        verifier: seal('kakeibo-vault-v2'),
        entries: { good: seal('ok'), bad: damaged },
      }),
    );
    const second = createSecretStore(file, fakeSafeStorage());
    await second.unlock(PASSWORD);
    expect(await second.get('good')).toBe('ok');
    expect(await second.get('bad')).toBeNull();
    expect(JSON.parse(await readFile(file, 'utf8')).entries.bad).toBe(damaged);
    expect(store.isUnlocked()).toBe(true);
  });

  it('does not decrypt an entry that was moved to another name in the file', async () => {
    const store = await unlockedStore();
    await store.set('a', 'secret-a');
    await store.set('b', 'secret-b');
    const raw = JSON.parse(await readFile(file, 'utf8'));
    raw.entries.b = raw.entries.a;
    await writeFile(file, JSON.stringify(raw));
    expect(await store.get('a')).toBe('secret-a');
    expect(await store.get('b')).toBeNull();
  });

  it('treats a file with invalid derivation parameters as no vault', async () => {
    const first = await unlockedStore();
    const raw = JSON.parse(await readFile(file, 'utf8'));
    await writeFile(file, JSON.stringify({ ...raw, kdf: { ...raw.kdf, N: 2 ** 22 } }));
    expect(await createSecretStore(file, fakeSafeStorage()).hasVault()).toBe(false);
    expect(first.isUnlocked()).toBe(true);
  });

  it('stays locked when the vault file cannot be written', async () => {
    const store = createSecretStore(join(file, 'missing-dir', 'secrets.json'), fakeSafeStorage());
    await expect(store.initVault(PASSWORD)).rejects.toThrow();
    expect(store.isUnlocked()).toBe(false);
  });

  it('removes the file and the key on destroy so a new vault can start', async () => {
    const store = await unlockedStore();
    await store.set('x', 'v');
    await store.destroy();
    expect(store.isUnlocked()).toBe(false);
    expect(await store.hasVault()).toBe(false);
    await store.initVault('a different long password');
    expect(await store.get('x')).toBeNull();
  });

  it('ignores a file in the old format and writes with mode 0600', async () => {
    await writeFile(file, JSON.stringify({ version: 1, entries: { x: 'AAAA' } }));
    const store = createSecretStore(file, fakeSafeStorage());
    expect(await store.hasVault()).toBe(false);
    await store.initVault(PASSWORD);
    const { stat } = await import('node:fs/promises');
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it('does not let a failed unlock block later writes', async () => {
    const store = await unlockedStore();
    await store.unlock('wrong wrong wrong').catch(() => {});
    await store.set('x', 'v');
    expect(await store.get('x')).toBe('v');
  });
});

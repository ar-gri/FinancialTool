const fs = require('node:fs/promises');
const vault = require('./vault');

const VERSION = 3;
/** Version 2 sealed entries without additional data; `unlock` upgrades such a file once. */
const LEGACY_VERSION = 2;
const VERIFIER_TEXT = 'kakeibo-vault-v3';
const LEGACY_VERIFIER_TEXT = 'kakeibo-vault-v2';
/** Ties each ciphertext to its slot, so entries cannot be swapped inside the file. */
const VERIFIER_AAD = 'kakeibo-vault-v3:verifier';
const entryAad = (name) => `kakeibo-vault-v3:entry:${name}`;
const MIN_PASSWORD_LENGTH = 12;

/** The vault is locked: the master password has not been entered since the app started. */
class LockedError extends Error {
  constructor() {
    super('The secret store is locked');
    this.name = 'LockedError';
    this.code = 'LOCKED';
  }
}

class WrongPasswordError extends Error {
  constructor() {
    super('Wrong master password');
    this.name = 'WrongPasswordError';
    this.code = 'WRONG_PASSWORD';
  }
}

class WeakPasswordError extends Error {
  constructor() {
    super(`The master password needs at least ${MIN_PASSWORD_LENGTH} characters`);
    this.name = 'WeakPasswordError';
    this.code = 'WEAK_PASSWORD';
  }
}

/**
 * Secret storage with two layers. A value is first encrypted with a key derived from the master
 * password (AES-GCM) and then with Electron's `safeStorage`, whose key sits in the OS keychain.
 * Someone who copies the file needs the keychain and the password; malware in the user session
 * can reach the keychain but still needs the password. Only ciphertext reaches the disk, and
 * writes fail when no keychain is usable instead of falling back to plain text.
 *
 * The derived key lives in memory from `unlock`/`initVault` until `lock`. A wrong password only
 * throws; it never changes the file. `safeStorage` is passed in so tests can supply a fake.
 */
function createSecretStore(filePath, safeStorage) {
  let queue = Promise.resolve();
  let key = null;

  function available() {
    if (!safeStorage.isEncryptionAvailable()) return false;
    // On Linux without a keyring Electron encrypts with a hard-coded password ("basic_text").
    const backend = safeStorage.getSelectedStorageBackend?.();
    return backend !== 'basic_text' && backend !== 'unknown';
  }

  function requireKeychain() {
    if (!available()) throw new Error('The OS keychain is not available');
  }

  /** The stored file, or `null` when missing, unreadable or from an older format. */
  async function readFile() {
    let text;
    try {
      text = await fs.readFile(filePath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
    try {
      const data = JSON.parse(text);
      if (
        (data?.version === VERSION || data?.version === LEGACY_VERSION) &&
        typeof data.salt === 'string' &&
        vault.isValidKdf(data.kdf) &&
        typeof data.verifier === 'string' &&
        data.entries &&
        typeof data.entries === 'object'
      ) {
        return data;
      }
    } catch {
      // fall through: unreadable content counts as no vault
    }
    return null;
  }

  async function writeFile(data) {
    const tmp = `${filePath}.tmp`;
    // A leftover temp file from a crash would keep its old permissions.
    await fs.rm(tmp, { force: true });
    // Flushed before the rename: a crash must leave the old file or the complete new one.
    const handle = await fs.open(tmp, 'w', 0o600);
    try {
      await handle.writeFile(JSON.stringify({ version: VERSION, ...data }));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.rename(tmp, filePath);
  }

  const seal = (plain, aad, withKey = key) =>
    safeStorage.encryptString(vault.encrypt(withKey, plain, aad)).toString('base64');
  const open = (encoded, aad, withKey = key) =>
    vault.decrypt(withKey, safeStorage.decryptString(Buffer.from(encoded, 'base64')), aad);

  function lockNow() {
    key?.fill(0);
    key = null;
  }

  /** Runs `task` after all earlier tasks; a failed task does not block the ones behind it. */
  function serialized(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }

  function checkKey(name) {
    if (typeof name !== 'string' || name === '') throw new Error('Secret key must be a string');
  }

  async function hasVault() {
    await queue;
    return (await readFile()) !== null;
  }

  const isUnlocked = () => key !== null;

  /** Creates a new, empty vault protected by `password` and leaves it unlocked. */
  function initVault(password) {
    return serialized(async () => {
      if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
        throw new WeakPasswordError();
      }
      requireKeychain();
      if (await readFile()) throw new Error('A vault already exists');
      const salt = vault.newSalt();
      const derived = await vault.deriveKey(password, salt);
      lockNow();
      key = derived;
      try {
        await writeFile({
          salt: salt.toString('base64'),
          kdf: vault.KDF,
          verifier: seal(VERIFIER_TEXT, VERIFIER_AAD),
          entries: {},
        });
      } catch (err) {
        // No vault on disk, so do not stay unlocked.
        lockNow();
        throw err;
      }
    });
  }

  /**
   * The version 2 file re-sealed with additional data. An entry that does not decrypt (damaged,
   * or the keychain failed for a moment) keeps its original ciphertext: the upgrade must never
   * destroy data. `get` treats it as not stored, as it did before.
   */
  function upgraded(data, withKey) {
    const entries = {};
    for (const [name, encoded] of Object.entries(data.entries)) {
      try {
        entries[name] = seal(open(encoded, undefined, withKey), entryAad(name), withKey);
      } catch {
        entries[name] = encoded;
      }
    }
    return {
      version: VERSION,
      salt: data.salt,
      kdf: data.kdf,
      verifier: seal(VERIFIER_TEXT, VERIFIER_AAD, withKey),
      entries,
    };
  }

  /** Derives the key and checks it against the stored verifier. Never writes. */
  function unlock(password) {
    return serialized(async () => {
      requireKeychain();
      const data = await readFile();
      if (!data) throw new Error('There is no vault to unlock');
      const derived = await vault.deriveKey(
        typeof password === 'string' ? password : '',
        Buffer.from(data.salt, 'base64'),
        data.kdf,
      );
      const legacy = data.version === LEGACY_VERSION;
      let verified;
      try {
        verified = open(data.verifier, legacy ? undefined : VERIFIER_AAD, derived);
      } catch {
        derived.fill(0);
        throw new WrongPasswordError();
      }
      if (verified !== (legacy ? LEGACY_VERIFIER_TEXT : VERIFIER_TEXT)) {
        derived.fill(0);
        throw new WrongPasswordError();
      }
      if (legacy) {
        try {
          await writeFile(upgraded(data, derived));
        } catch (err) {
          // The old file is untouched (temp file and rename), so the next unlock tries again.
          derived.fill(0);
          throw err;
        }
      }
      lockNow();
      key = derived;
    });
  }

  function lock() {
    lockNow();
  }

  /** Deletes the file and forgets the key: the next login starts with a new master password. */
  function destroy() {
    return serialized(async () => {
      lockNow();
      await fs.rm(filePath, { force: true });
    });
  }

  async function get(name) {
    checkKey(name);
    await queue;
    if (!key) throw new LockedError();
    const encoded = (await readFile())?.entries[name];
    if (typeof encoded !== 'string') return null;
    requireKeychain();
    try {
      return open(encoded, entryAad(name));
    } catch {
      // The keychain key changed or the entry is damaged; treat it as not stored.
      return null;
    }
  }

  function set(name, value) {
    return serialized(async () => {
      checkKey(name);
      if (typeof value !== 'string') throw new Error('Secret value must be a string');
      if (!key) throw new LockedError();
      requireKeychain();
      const data = await readFile();
      if (!data) throw new Error('There is no vault to write to');
      if (data.version !== VERSION) throw new Error('The vault must be unlocked to be upgraded');
      data.entries[name] = seal(value, entryAad(name));
      await writeFile(data);
    });
  }

  function remove(name) {
    checkKey(name);
    return serialized(async () => {
      const data = await readFile();
      if (!data || !Object.hasOwn(data.entries, name)) return;
      delete data.entries[name];
      await writeFile(data);
    });
  }

  return { available, hasVault, isUnlocked, initVault, unlock, lock, destroy, get, set, remove };
}

module.exports = {
  createSecretStore,
  LockedError,
  WrongPasswordError,
  WeakPasswordError,
  MIN_PASSWORD_LENGTH,
};

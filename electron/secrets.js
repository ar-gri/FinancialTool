const fs = require('node:fs/promises');

const VERSION = 1;

/**
 * Secret storage backed by Electron's `safeStorage`, which encrypts with a key held in the OS
 * keychain (macOS Keychain, Windows DPAPI, libsecret/kwallet on Linux). Only ciphertext reaches
 * the disk. When no keychain is usable, writes fail instead of falling back to plain text.
 *
 * `safeStorage` is passed in so tests can supply a fake.
 */
function createSecretStore(filePath, safeStorage) {
  let queue = Promise.resolve();

  function available() {
    if (!safeStorage.isEncryptionAvailable()) return false;
    // On Linux without a keyring Electron encrypts with a hard-coded password ("basic_text").
    const backend = safeStorage.getSelectedStorageBackend?.();
    return backend !== 'basic_text' && backend !== 'unknown';
  }

  async function readEntries() {
    let text;
    try {
      text = await fs.readFile(filePath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return {};
      throw err;
    }
    try {
      const data = JSON.parse(text);
      if (data?.version === VERSION && data.entries && typeof data.entries === 'object') {
        return data.entries;
      }
    } catch {
      // fall through: unreadable content counts as empty
    }
    return {};
  }

  async function writeEntries(entries) {
    const tmp = `${filePath}.tmp`;
    // A leftover temp file from a crash would keep its old permissions.
    await fs.rm(tmp, { force: true });
    await fs.writeFile(tmp, JSON.stringify({ version: VERSION, entries }), { mode: 0o600 });
    await fs.rename(tmp, filePath);
  }

  /** Runs `task` after all earlier writes; a failed write does not block the ones behind it. */
  function serialized(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }

  function checkKey(key) {
    if (typeof key !== 'string' || key === '') throw new Error('Secret key must be a string');
  }

  async function get(key) {
    checkKey(key);
    await queue;
    const encoded = (await readEntries())[key];
    if (typeof encoded !== 'string') return null;
    if (!available()) throw new Error('The OS keychain is not available');
    try {
      return safeStorage.decryptString(Buffer.from(encoded, 'base64'));
    } catch {
      // The keychain key changed or the entry is damaged; treat it as not stored.
      return null;
    }
  }

  function set(key, value) {
    return serialized(async () => {
      checkKey(key);
      if (typeof value !== 'string') throw new Error('Secret value must be a string');
      if (!available()) throw new Error('The OS keychain is not available');
      const entries = await readEntries();
      entries[key] = safeStorage.encryptString(value).toString('base64');
      await writeEntries(entries);
    });
  }

  function remove(key) {
    checkKey(key);
    return serialized(async () => {
      const entries = await readEntries();
      if (!Object.hasOwn(entries, key)) return;
      delete entries[key];
      await writeEntries(entries);
    });
  }

  return { available, get, set, remove };
}

module.exports = { createSecretStore };

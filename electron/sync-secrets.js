const fs = require('node:fs/promises');

/** The only names the renderer may store; anything else is refused. */
const NAMES = ['enabled', 'clientId', 'clientSecret', 'passphrase', 'refreshToken'];

/**
 * The sync settings (Google client, passphrase, refresh token) in one file, encrypted with
 * Electron's `safeStorage`, whose key sits in the OS keychain. Without a usable keychain writes
 * fail instead of falling back to plain text. `safeStorage` is passed in so tests can fake it.
 */
function createSyncSecrets(filePath, safeStorage) {
  let queue = Promise.resolve();

  function requireKeychain() {
    const backend = safeStorage.getSelectedStorageBackend?.();
    if (!safeStorage.isEncryptionAvailable() || backend === 'basic_text' || backend === 'unknown') {
      throw new Error('The OS keychain is not available');
    }
  }

  function checkName(name) {
    if (!NAMES.includes(name)) throw new Error('Unknown sync setting');
  }

  async function readAll() {
    let text;
    try {
      text = await fs.readFile(filePath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return {};
      throw err;
    }
    try {
      return JSON.parse(safeStorage.decryptString(Buffer.from(text, 'base64')));
    } catch {
      // Unreadable (for example another keychain): treated as empty, the user connects again.
      return {};
    }
  }

  async function writeAll(values) {
    requireKeychain();
    const tmp = `${filePath}.tmp`;
    await fs.rm(tmp, { force: true });
    const sealed = safeStorage.encryptString(JSON.stringify(values)).toString('base64');
    await fs.writeFile(tmp, sealed, { mode: 0o600 });
    await fs.rename(tmp, filePath);
  }

  /** Runs `task` after all earlier tasks, so two writes cannot overwrite each other. */
  function serialized(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }

  return {
    get(name) {
      checkName(name);
      return serialized(async () => (await readAll())[name] ?? null);
    },
    set(name, value) {
      checkName(name);
      if (typeof value !== 'string') throw new Error('A sync setting must be text');
      return serialized(async () => writeAll({ ...(await readAll()), [name]: value }));
    },
    remove(name) {
      checkName(name);
      return serialized(async () => {
        const { [name]: _removed, ...rest } = await readAll();
        await writeAll(rest);
      });
    },
    clear() {
      return serialized(() => fs.rm(filePath, { force: true }));
    },
  };
}

module.exports = { createSyncSecrets, NAMES };

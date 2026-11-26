const fs = require('node:fs/promises');

const VERSION = 1;

/**
 * JSON file storage. `load` returns the parsed data or `null` when there is
 * nothing usable; `save` writes atomically and in call order.
 */
function createStorage(filePath) {
  let queue = Promise.resolve();

  async function load() {
    let text;
    try {
      text = await fs.readFile(filePath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
    try {
      const data = JSON.parse(text);
      if (data && data.version === VERSION) return data;
    } catch {
      // fall through: treat unparsable content like an unknown version
    }
    // Keep the unreadable file for recovery instead of overwriting it on the next save;
    // the timestamp keeps an earlier backup from being replaced.
    await fs.rename(filePath, `${filePath}.${Date.now()}.bak`);
    return null;
  }

  function save(data) {
    const write = async () => {
      const tmp = `${filePath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(data, null, 2));
      await fs.rename(tmp, filePath);
    };
    // A failed write must not block the writes queued behind it.
    const result = queue.then(write);
    queue = result.catch(() => {});
    return result;
  }

  return { load, save };
}

module.exports = { createStorage, VERSION };

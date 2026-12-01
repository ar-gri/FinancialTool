const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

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

  /**
   * Deletes the data file together with its `.tmp` leftover and `.bak` backups of unreadable
   * files, after all queued saves. Used by the app reset, so no old data stays behind.
   */
  function clear() {
    const remove = async () => {
      const dir = path.dirname(filePath);
      const base = path.basename(filePath);
      const names = await fs.readdir(dir).catch(() => []);
      const own = (n) =>
        n === base || n === `${base}.tmp` || (n.startsWith(`${base}.`) && n.endsWith('.bak'));
      await Promise.all(names.filter(own).map((n) => fs.rm(path.join(dir, n), { force: true })));
    };
    const result = queue.then(remove);
    queue = result.catch(() => {});
    return result;
  }

  return { load, save, clear };
}

const RECEIPT_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
};
const MIME_BY_EXTENSION = Object.fromEntries(
  Object.entries(RECEIPT_TYPES).map(([mime, ext]) => [ext, mime]),
);
const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

/**
 * Stores receipt images in `dir`. `save` returns the path relative to the data directory
 * (`receipts/<uuid>.<ext>`). The file name is generated and the extension comes from the
 * MIME type allowlist, so nothing the renderer sends can choose where the file goes.
 */
function createReceiptStore(dir) {
  async function save(bytes, mimeType) {
    const ext = Object.hasOwn(RECEIPT_TYPES, mimeType) ? RECEIPT_TYPES[mimeType] : null;
    if (!ext) throw new Error(`Unsupported receipt type: ${mimeType}`);
    const buffer = Buffer.from(bytes);
    if (buffer.length === 0 || buffer.length > MAX_RECEIPT_BYTES) {
      throw new Error('Receipt must be between 1 byte and 10 MB');
    }
    await fs.mkdir(dir, { recursive: true });
    const name = `${crypto.randomUUID()}.${ext}`;
    await fs.writeFile(path.join(dir, name), buffer, { flag: 'wx' });
    return `${path.basename(dir)}/${name}`;
  }
  /**
   * Reads a receipt by the value `save` returned. Only the exact shape `save` produces is
   * accepted, so a crafted value cannot reach a file outside the receipts folder.
   */
  async function read(value) {
    const [folder, name, ...rest] = String(value).split('/');
    const match = /^[0-9a-f-]{36}\.([a-z]+)$/.exec(name ?? '');
    const mimeType =
      match && Object.hasOwn(MIME_BY_EXTENSION, match[1]) ? MIME_BY_EXTENSION[match[1]] : null;
    if (folder !== path.basename(dir) || rest.length > 0 || !mimeType) {
      throw new Error('Not a receipt path');
    }
    const bytes = await fs.readFile(path.join(dir, name));
    return { bytes: new Uint8Array(bytes), mimeType };
  }
  /** Deletes the receipts folder with every image in it. */
  async function clear() {
    await fs.rm(dir, { recursive: true, force: true });
  }
  return { save, read, clear };
}

module.exports = { createStorage, createReceiptStore, VERSION, MAX_RECEIPT_BYTES };

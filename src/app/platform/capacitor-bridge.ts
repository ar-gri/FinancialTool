import { StorageBridge } from '../data/storage';
import { STORE_VERSION, StoreData } from '../data/model';

/** The part of `@capacitor/filesystem` this bridge calls. */
export interface FilesystemApi {
  readFile(o: { path: string; directory: string; encoding: string }): Promise<{ data: unknown }>;
  writeFile(o: {
    path: string;
    directory: string;
    data: string;
    encoding?: string;
    recursive?: boolean;
  }): Promise<unknown>;
  rename(o: { from: string; to: string; directory: string }): Promise<void>;
  deleteFile(o: { path: string; directory: string }): Promise<void>;
  readdir(o: { path: string; directory: string }): Promise<{ files: { name: string }[] }>;
  rmdir(o: { path: string; directory: string; recursive: boolean }): Promise<void>;
  getUri?(o: { path: string; directory: string }): Promise<{ uri: string }>;
}

interface CapacitorWindow {
  Capacitor?: {
    nativePromise?: (plugin: string, method: string, options: object) => Promise<unknown>;
    convertFileSrc?: (uri: string) => string;
  };
}

/** `Directory.Data` of the plugin: the app-private files folder, the counterpart of Electron's userData. */
const DATA = 'DATA';
const FILE = 'kakeibo.json';
const TMP = `${FILE}.tmp`;
const RECEIPT_DIR = 'receipts';
const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
const RECEIPT_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
};

/**
 * Storage for the Android app. It writes the same `kakeibo.json` and `receipts/<uuid>.<ext>`
 * layout as `electron/storage.js`, so the files can be moved between desktop and phone.
 *
 * The plugin is called through `Capacitor.nativePromise`, which the Android shell injects, so
 * `src/` needs neither `@capacitor/core` nor `@capacitor/filesystem`. The plugin itself is
 * installed in `mobile/package.json`; `cap sync` registers it in the native project.
 */
export function capacitorBridge(win: object = window): StorageBridge | null {
  const capacitor = (win as CapacitorWindow).Capacitor;
  const call = capacitor?.nativePromise;
  if (!call) return null;
  const method =
    <T>(name: string) =>
    (options: object) =>
      call.call(capacitor, 'Filesystem', name, options) as Promise<T>;
  return createCapacitorBridge(
    {
      readFile: method('readFile'),
      writeFile: method('writeFile'),
      rename: method('rename'),
      deleteFile: method('deleteFile'),
      readdir: method('readdir'),
      rmdir: method('rmdir'),
      getUri: method('getUri'),
    },
    capacitor.convertFileSrc?.bind(capacitor),
  );
}

export function createCapacitorBridge(
  fs: FilesystemApi,
  convertFileSrc?: (uri: string) => string,
): StorageBridge {
  let queue: Promise<unknown> = Promise.resolve();
  // A failed write must not block the writes queued behind it.
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  };

  // Lists the data folder itself, which always exists; a failure here is a real error and must
  // not look like an empty folder, or the next save would overwrite data that is still there.
  const names = async (): Promise<string[]> =>
    (await fs.readdir({ path: '', directory: DATA })).files.map((f) => f.name);

  const read = async (path: string): Promise<unknown> => {
    const { data } = await fs.readFile({ path, directory: DATA, encoding: 'utf8' });
    return JSON.parse(String(data));
  };

  const isStore = (data: unknown): data is StoreData =>
    !!data && (data as StoreData).version === STORE_VERSION;

  async function load(): Promise<StoreData | null> {
    const present = await names();
    if (present.includes(FILE)) {
      try {
        const data = await read(FILE);
        if (isStore(data)) return data;
      } catch {
        // fall through: treat unparsable content like an unknown version
      }
      // Keep the unreadable file for recovery instead of overwriting it on the next save.
      await fs.rename({ from: FILE, to: `${FILE}.${Date.now()}.bak`, directory: DATA });
      return null;
    }
    // A crash between deleting the old file and renaming the new one (see `save`) leaves only
    // the temp file. It is complete when it parses, because the rename comes after the write.
    if (present.includes(TMP)) {
      try {
        const data = await read(TMP);
        if (isStore(data)) {
          await fs.rename({ from: TMP, to: FILE, directory: DATA });
          return data;
        }
      } catch {
        // a half-written temp file: nothing to recover
      }
    }
    return null;
  }

  function save(data: StoreData): Promise<void> {
    return enqueue(async () => {
      // `JSON.stringify(data, null, 2)` is what the desktop writes.
      await fs.writeFile({
        path: TMP,
        directory: DATA,
        data: JSON.stringify(data, null, 2),
        encoding: 'utf8',
      });
      try {
        await fs.rename({ from: TMP, to: FILE, directory: DATA });
      } catch (err) {
        // Where rename does not replace an existing file, remove the old one first. The temp
        // file is already complete, so `load` can still recover from a crash in between.
        const present = await names();
        if (!present.includes(FILE) || !present.includes(TMP)) throw err;
        await fs.deleteFile({ path: FILE, directory: DATA });
        await fs.rename({ from: TMP, to: FILE, directory: DATA });
      }
    });
  }

  async function saveReceipt(bytes: Uint8Array, mimeType: string): Promise<string> {
    const ext = Object.hasOwn(RECEIPT_EXTENSIONS, mimeType) ? RECEIPT_EXTENSIONS[mimeType] : null;
    if (!ext) throw new Error(`Unsupported receipt type: ${mimeType}`);
    if (bytes.length === 0 || bytes.length > MAX_RECEIPT_BYTES) {
      throw new Error('Receipt must be between 1 byte and 10 MB');
    }
    const path = `${RECEIPT_DIR}/${crypto.randomUUID()}.${ext}`;
    // No encoding: the plugin writes base64 data as binary.
    await fs.writeFile({ path, directory: DATA, data: toBase64(bytes), recursive: true });
    return path;
  }

  /** The WebView URL of a stored receipt, so that `<img>` can show it. */
  const receiptUrl =
    fs.getUri && convertFileSrc
      ? async (receipt: string): Promise<string | null> => {
          const { uri } = await fs.getUri!({ path: receipt, directory: DATA });
          return convertFileSrc(uri);
        }
      : undefined;

  /** Deletes the data file, its temp file, the `.bak` backups and the receipts folder. */
  function reset(): Promise<void> {
    return enqueue(async () => {
      const own = (n: string) =>
        n === FILE || n === TMP || (n.startsWith(`${FILE}.`) && n.endsWith('.bak'));
      for (const name of (await names()).filter(own)) {
        await fs.deleteFile({ path: name, directory: DATA });
      }
      if ((await names()).includes(RECEIPT_DIR)) {
        await fs.rmdir({ path: RECEIPT_DIR, directory: DATA, recursive: true });
      }
    });
  }

  return { load, save, saveReceipt, reset, ...(receiptUrl && { receiptUrl }) };
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  // Chunked, because spreading millions of arguments into fromCharCode overflows the stack.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

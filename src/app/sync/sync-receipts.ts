import { StoreData, Transaction } from '../data/model';
import { AppDataDrive } from './google-drive';
import { open, seal, SyncKey } from './sync-crypto';
import { SyncFile } from './sync-merge';

/** The receipt files of this device, as the storage bridge offers them. */
export interface ReceiptFiles {
  read(path: string): Promise<{ bytes: Uint8Array; mimeType: string }>;
  save(bytes: Uint8Array, mimeType: string): Promise<string>;
}

/**
 * Makes transactions portable between devices and moves the receipt files. In the sync file a
 * transaction carries `receiptRef` (`<sha256>:<mime type>`) instead of the device's `receipt` path.
 * Receipt files sit next to the snapshot in Drive as `r-<sha256>`, sealed with the same key.
 */
export interface ReceiptSync {
  /** Replaces each `receipt` path by a `receiptRef`. */
  toPortable(data: StoreData): Promise<StoreData>;
  /** Uploads the receipt files the sync file refers to and Drive lacks. */
  upload(drive: AppDataDrive, key: SyncKey, file: SyncFile): Promise<void>;
  /** Replaces each `receiptRef` by a local path, downloading files this device lacks. */
  fromPortable(data: StoreData, drive: AppDataDrive, key: SyncKey): Promise<StoreData>;
}

const CACHE_KEY = 'kakeibo.sync.receipts';
const PREFIX = 'r-';
/** A receipt this device could not read; other devices drop it, this one keeps its path. */
const LOST = 'lost';

type Cache = Record<string, { hash: string; mime: string }>;
type PortableTransaction = Omit<Transaction, 'receipt'> & { receiptRef?: string; receipt?: string };

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The mime type, a line break, then the image bytes: one blob to seal. */
function pack(bytes: Uint8Array, mime: string): Uint8Array {
  const head = new TextEncoder().encode(`${mime}\n`);
  const out = new Uint8Array(head.length + bytes.length);
  out.set(head);
  out.set(bytes, head.length);
  return out;
}

function unpack(blob: Uint8Array): { bytes: Uint8Array; mime: string } {
  const end = blob.indexOf(0x0a);
  if (end < 0) throw new Error('The receipt file in Drive is damaged');
  return { mime: new TextDecoder().decode(blob.slice(0, end)), bytes: blob.slice(end + 1) };
}

export function createReceiptSync(
  files: ReceiptFiles,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
): ReceiptSync {
  const cache: Cache = (() => {
    try {
      return JSON.parse(storage.getItem(CACHE_KEY) ?? '{}');
    } catch {
      return {};
    }
  })();
  /** Local path of each known receipt hash. */
  const pathOf = new Map<string, string>();
  /** The path a transaction had when it was made portable. */
  const original = new Map<string, string>();
  const persist = () => storage.setItem(CACHE_KEY, JSON.stringify(cache));

  return {
    async toPortable(data) {
      original.clear();
      const transactions: PortableTransaction[] = [];
      for (const tx of data.transactions) {
        const { receipt, ...rest } = tx;
        if (!receipt) {
          transactions.push(rest);
          continue;
        }
        original.set(tx.id, receipt);
        let known = cache[receipt];
        if (!known) {
          try {
            const { bytes, mimeType } = await files.read(receipt);
            known = cache[receipt] = { hash: await sha256Hex(bytes), mime: mimeType };
          } catch {
            transactions.push({ ...rest, receiptRef: LOST });
            continue;
          }
        }
        pathOf.set(known.hash, receipt);
        transactions.push({ ...rest, receiptRef: `${known.hash}:${known.mime}` });
      }
      persist();
      return { ...data, transactions: transactions as unknown as Transaction[] };
    },

    async upload(drive, key, file) {
      const wanted = new Map<string, string>();
      for (const [name, entry] of Object.entries(file.entries)) {
        const ref = entry.value?.['receiptRef'];
        if (!name.startsWith('transactions:') || entry.deleted || typeof ref !== 'string') continue;
        if (ref === LOST) continue;
        wanted.set(ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1));
      }
      if (wanted.size === 0) return;
      const existing = new Set((await drive.list()).map((f) => f.name));
      for (const [hash, mime] of wanted) {
        const path = pathOf.get(hash);
        if (!path || existing.has(PREFIX + hash)) continue;
        const { bytes } = await files.read(path);
        await drive.write(PREFIX + hash, await seal(key, pack(bytes, mime)));
      }
    },

    async fromPortable(data, drive, key) {
      const transactions: Transaction[] = [];
      let names: Map<string, string> | null = null;
      for (const tx of data.transactions as unknown as PortableTransaction[]) {
        const { receiptRef, receipt: _drop, ...rest } = tx;
        if (!receiptRef) {
          transactions.push(rest as Transaction);
          continue;
        }
        if (receiptRef === LOST) {
          const kept = original.get(tx.id);
          transactions.push((kept ? { ...rest, receipt: kept } : rest) as Transaction);
          continue;
        }
        const hash = receiptRef.slice(0, receiptRef.indexOf(':'));
        let path = pathOf.get(hash);
        if (!path) {
          names ??= new Map((await drive.list()).map((f) => [f.name, f.id]));
          const id = names.get(PREFIX + hash);
          try {
            if (!id) throw new Error('missing');
            const { bytes, mime } = unpack(await open(key, await drive.read(id)));
            path = await files.save(bytes, mime);
            pathOf.set(hash, path);
            cache[path] = { hash, mime };
          } catch {
            // A receipt that is gone or unreadable in Drive must not block the sync: the
            // transaction arrives without it.
            transactions.push(rest as Transaction);
            continue;
          }
        }
        transactions.push({ ...rest, receipt: path } as Transaction);
      }
      persist();
      return { ...data, transactions };
    },
  };
}

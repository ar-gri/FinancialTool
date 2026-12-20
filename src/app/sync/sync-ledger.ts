/** Collections of records that carry an `id`; each record is merged on its own. */
export const SYNC_COLLECTIONS = [
  'categories',
  'transactions',
  'recurring',
  'categoryRules',
  'savingsTransfers',
  'goals',
  'deposits',
  'pocketMoney',
  'pocketSpends',
  'reflections',
] as const;
export type SyncCollection = (typeof SYNC_COLLECTIONS)[number];

/** Single objects that are merged as one record each; the newer one wins as a whole. */
export const SYNC_SINGLETONS = ['settings', 'game', 'categoryKeywords'] as const;
export type SyncSingleton = (typeof SYNC_SINGLETONS)[number];

/** Settings that belong to one device and stay out of the sync. */
export const DEVICE_SETTINGS = ['theme', 'language'] as const;

/** How long a deletion is remembered; a device offline for longer re-sends its unchanged copy as new. */
export const TOMBSTONE_DAYS = 60;
export const TOMBSTONE_MS = TOMBSTONE_DAYS * 24 * 60 * 60 * 1000;

export type RecordValue = Record<string, unknown>;

/** Key of a record in the ledger and in the sync file: `transactions:abc`, `settings:`. */
export function recordKey(kind: string, id = ''): string {
  return `${kind}:${id}`;
}

/** What this device knows about one record. */
export interface LedgerEntry {
  /** Content hash of the record as last seen on this device. */
  hash: string;
  /** When the record last changed, in ms since the epoch; the newer side wins a merge. */
  at: number;
  /** Set when the record was deleted here or merged away. */
  deleted?: true;
  /**
   * Hash at the last merge with the sync file. Missing for a record never synced. A record that is
   * unchanged since then and absent from the file was purged there and is removed here too.
   */
  base?: string;
}

export type Ledger = Record<string, LedgerEntry>;

/** JSON with sorted keys, so equal records give equal text. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** A 53-bit string hash (cyrb53); enough to tell whether a record changed. */
export function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function hashRecord(value: unknown): string {
  return hashText(stableStringify(value));
}

const LEDGER_KEY = 'kakeibo.sync.ledger';

/** Reads the ledger from a `Storage`; an unreadable value counts as an empty ledger. */
export function loadLedger(storage: Pick<Storage, 'getItem'>): Ledger {
  try {
    const parsed = JSON.parse(storage.getItem(LEDGER_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLedger(storage: Pick<Storage, 'setItem'>, ledger: Ledger): void {
  storage.setItem(LEDGER_KEY, JSON.stringify(ledger));
}

export function clearLedger(storage: Pick<Storage, 'removeItem'>): void {
  storage.removeItem(LEDGER_KEY);
}

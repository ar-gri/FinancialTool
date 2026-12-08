import { mergeDuplicateCategories } from '../data/category-dedupe';
import { StoreData } from '../data/model';
import { mergeDuplicateTransactions } from '../data/transaction-dedupe';
import {
  DEVICE_SETTINGS,
  hashRecord,
  Ledger,
  LedgerEntry,
  RecordValue,
  recordKey,
  SYNC_COLLECTIONS,
  SYNC_SINGLETONS,
  SyncCollection,
  SyncSingleton,
  TOMBSTONE_MS,
} from './sync-ledger';

/** One record in the sync file: its value, or a tombstone. */
export interface SyncEntry {
  at: number;
  deleted?: true;
  value?: RecordValue;
}

/** The content of the sync file before encryption. */
export interface SyncFile {
  format: 1;
  entries: Record<string, SyncEntry>;
  dismissedBankRefs: string[];
  /** Dismissed recurring proposals; missing in files written before they were synced. */
  dismissedRecurring?: string[];
}

export interface MergeInput {
  data: StoreData;
  ledger: Ledger;
  /** The decrypted sync file, or `null` when none exists yet. */
  remote: SyncFile | null;
  /** Current time in ms since the epoch. */
  now: number;
}

export interface MergeResult {
  /** The data after the merge; the same object as the input when nothing came from the file. */
  data: StoreData;
  ledger: Ledger;
  /** What to upload. */
  file: SyncFile;
  /** Whether the file changed local data, so that the store must be updated. */
  changedLocal: boolean;
}

const isSingleton = (key: string) => SYNC_SINGLETONS.some((s) => key === recordKey(s));

/** The records of the data, keyed for the ledger. Device-only settings are left out. */
export function extractRecords(data: StoreData): Map<string, RecordValue> {
  const records = new Map<string, RecordValue>();
  for (const kind of SYNC_COLLECTIONS) {
    for (const record of recordsOf(data, kind)) {
      records.set(recordKey(kind, record.id), record);
    }
  }
  const settings: RecordValue = { ...data.settings };
  for (const name of DEVICE_SETTINGS) delete settings[name];
  records.set(recordKey('settings'), settings);
  records.set(recordKey('game'), data.game as unknown as RecordValue);
  if (data.categoryKeywords) {
    records.set(recordKey('categoryKeywords'), data.categoryKeywords as RecordValue);
  }
  return records;
}

/** Marks records changed or deleted since the ledger was last written. */
function detectLocalChanges(
  ledger: Ledger,
  local: Map<string, RecordValue>,
  now: number,
  newAt: number,
): Ledger {
  const next: Ledger = { ...ledger };
  for (const [key, value] of local) {
    const hash = hashRecord(value);
    const known = next[key];
    if (known && !known.deleted && known.hash === hash) continue;
    next[key] = { hash, at: known ? now : newAt, base: known?.deleted ? undefined : known?.base };
  }
  for (const [key, known] of Object.entries(ledger)) {
    if (local.has(key) || known.deleted || isSingleton(key)) continue;
    next[key] = { hash: known.hash, at: now, deleted: true, base: known.base };
  }
  return next;
}

/**
 * Merges the data of this device with the sync file, record by record. The newer `at` wins; on a
 * tie the file wins. A record that this device synced before, has not changed since and is
 * missing from the file was purged there (its tombstone expired) and is removed here.
 */
export function mergeSync({ data, ledger, remote, now }: MergeInput): MergeResult {
  const local = extractRecords(data);
  // A device meeting an existing file for the first time has no history: on a conflict the file
  // wins, so that the defaults of a fresh install do not overwrite synced data.
  const firstContact = remote !== null && Object.keys(ledger).length === 0;
  const marked = detectLocalChanges(ledger, local, now, firstContact ? 0 : now);
  const remoteEntries = remote?.entries ?? {};
  const outLedger: Ledger = {};
  const outEntries: Record<string, SyncEntry> = {};
  /** Records taken from the file, and keys removed because of it. */
  const adopted = new Map<string, RecordValue>();
  const removed = new Set<string>();

  for (const key of new Set([...Object.keys(marked), ...Object.keys(remoteEntries)])) {
    const mine = marked[key];
    const theirs = remoteEntries[key];

    if (!theirs) {
      if (!mine || mine.deleted) continue;
      if (remote && mine.base !== undefined && mine.base === mine.hash && !isSingleton(key)) {
        removed.add(key);
        continue;
      }
      outLedger[key] = { ...mine, base: mine.hash };
      outEntries[key] = { at: mine.at, value: local.get(key) };
      continue;
    }

    if (!mine || theirs.at >= mine.at) {
      outEntries[key] = theirs;
      outLedger[key] = entryFromRemote(theirs);
      const same =
        mine &&
        (theirs.deleted ? mine.deleted : !mine.deleted && mine.hash === outLedger[key].hash);
      if (same) continue;
      if (theirs.deleted) removed.add(key);
      else adopted.set(key, theirs.value!);
      continue;
    }

    outLedger[key] = { ...mine, base: mine.hash };
    outEntries[key] = mine.deleted
      ? { at: mine.at, deleted: true }
      : { at: mine.at, value: local.get(key) };
  }

  for (const [key, entry] of Object.entries(outEntries)) {
    if (entry.deleted && entry.at < now - TOMBSTONE_MS) {
      delete outEntries[key];
      delete outLedger[key];
    }
  }

  const refs = [
    ...new Set([...(data.dismissedBankRefs ?? []), ...(remote?.dismissedBankRefs ?? [])]),
  ];
  const refsChanged = refs.length !== (data.dismissedBankRefs ?? []).length;
  const dismissed = [
    ...new Set([...(data.dismissedRecurring ?? []), ...(remote?.dismissedRecurring ?? [])]),
  ];
  const dismissedChanged = dismissed.length !== (data.dismissedRecurring ?? []).length;
  const changedFromFile = adopted.size > 0 || removed.size > 0 || refsChanged || dismissedChanged;
  const file: SyncFile = {
    format: 1,
    entries: outEntries,
    dismissedBankRefs: refs,
    dismissedRecurring: dismissed,
  };
  const applied = changedFromFile ? applyToData(data, adopted, removed, refs, dismissed) : data;
  // The collapses are not in the file yet; the next round sees it as a local change and uploads it.
  const deduped = mergeDuplicateTransactions(mergeDuplicateCategories(applied));
  const changedLocal = changedFromFile || deduped !== applied;
  return { data: deduped, ledger: outLedger, file, changedLocal };
}

function entryFromRemote(theirs: SyncEntry): LedgerEntry {
  if (theirs.deleted) return { hash: '', at: theirs.at, deleted: true };
  const hash = hashRecord(theirs.value);
  return { hash, at: theirs.at, base: hash };
}

function applyToData(
  data: StoreData,
  adopted: Map<string, RecordValue>,
  removed: Set<string>,
  refs: string[],
  dismissed: string[],
): StoreData {
  const next: StoreData = {
    ...data,
    dismissedBankRefs: refs,
    ...(dismissed.length > 0 && { dismissedRecurring: dismissed }),
  };
  for (const kind of SYNC_COLLECTIONS) {
    const prefix = recordKey(kind);
    const kept = recordsOf(data, kind)
      .filter((r) => !removed.has(prefix + r.id))
      .map((r) => adopted.get(prefix + r.id) ?? r);
    const known = new Set<unknown>(kept.map((r) => r['id']));
    for (const [key, value] of adopted) {
      if (key.startsWith(prefix) && !known.has(key.slice(prefix.length))) kept.push(value as never);
    }
    setCollection(next, kind, kept);
  }
  const settings = adopted.get(recordKey('settings'));
  if (settings) next.settings = { ...data.settings, ...settings } as StoreData['settings'];
  const game = adopted.get(recordKey('game'));
  if (game) next.game = game as unknown as StoreData['game'];
  const keywords = adopted.get(recordKey('categoryKeywords'));
  if (keywords) next.categoryKeywords = keywords as StoreData['categoryKeywords'];
  return next;
}

type IdRecord = RecordValue & { id: string };

function recordsOf(data: StoreData, kind: SyncCollection): IdRecord[] {
  return (data[kind] ?? []) as unknown as IdRecord[];
}

function setCollection(data: StoreData, kind: SyncCollection, records: unknown[]): void {
  (data as unknown as Record<SyncCollection | SyncSingleton, unknown>)[kind] = records;
}

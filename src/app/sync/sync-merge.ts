import { mergeDuplicateCategories } from '../data/category-dedupe';
import { StoreData } from '../data/model';
import { sumPayouts } from '../game/gold';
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

/** When one device last synced, by that device's own clock. */
export interface DeviceStamp {
  name: string;
  at: number;
}

/** The content of the sync file before encryption. */
export interface SyncFile {
  format: 1;
  entries: Record<string, SyncEntry>;
  dismissedBankRefs: string[];
  /** Dismissed recurring proposals; missing in files written before they were synced. */
  dismissedRecurring?: string[];
  /** Last sync per device id. Absent in files from older versions. */
  devices?: Record<string, DeviceStamp>;
  /** The device that uploaded this file; its stamp pairs with Drive's upload time of the file. */
  lastWriter?: string;
}

/** A local record that lost to a newer version from the file although it had unsynced changes. */
export interface OverwrittenRecord {
  /** Ledger key, for example `transactions:abc`. */
  key: string;
  /** The collection or singleton the record belongs to. */
  kind: string;
  /** The local record was replaced by another version, or removed by a deletion. */
  change: 'replaced' | 'removed';
  /** When the lost local change was made, by this device's clock. */
  localAt: number;
  /** When the winning change was made, by the other device's clock. */
  remoteAt: number;
  /** Name, title, note or date of the lost local record; empty when it has none. */
  label: string;
}

export interface MergeInput {
  data: StoreData;
  ledger: Ledger;
  /** The decrypted sync file, or `null` when none exists yet. */
  remote: SyncFile | null;
  /** Current time in ms since the epoch. */
  now: number;
  /** This device; its entry in the file is set to `now`. Without it the device list stays as it is. */
  device?: { id: string; name: string };
}

export interface MergeResult {
  /** The data after the merge; the same object as the input when nothing came from the file. */
  data: StoreData;
  ledger: Ledger;
  /** What to upload. */
  file: SyncFile;
  /** Whether the file changed local data, so that the store must be updated. */
  changedLocal: boolean;
  /** Local records with unsynced changes that the file replaced; the other device's change was newer. */
  overwritten: OverwrittenRecord[];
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
export function mergeSync({ data, ledger, remote, now, device }: MergeInput): MergeResult {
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
  const overwritten: OverwrittenRecord[] = [];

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
      // Without a local change since the last merge this is an ordinary update, not a lost edit.
      // At 0 the record is a fresh install's default, which the file is meant to replace.
      if (mine && !mine.deleted && mine.at > 0 && mine.hash !== mine.base) {
        overwritten.push({
          key,
          kind: key.slice(0, key.indexOf(':')),
          change: theirs.deleted ? 'removed' : 'replaced',
          localAt: mine.at,
          remoteAt: theirs.at,
          label: labelOf(local.get(key)),
        });
      }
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
  if (device || remote?.devices) {
    file.devices = { ...remote?.devices };
    if (device) {
      file.devices[device.id] = { name: device.name, at: now };
      file.lastWriter = device.id;
    }
  }
  const applied = changedFromFile ? applyToData(data, adopted, removed, refs, dismissed) : data;
  // The collapses are not in the file yet; the next round sees it as a local change and uploads it.
  const deduped = mergeDuplicateTransactions(mergeDuplicateCategories(applied));
  const changedLocal = changedFromFile || deduped !== applied;
  return { data: deduped, ledger: outLedger, file, changedLocal, overwritten };
}

function labelOf(record: RecordValue | undefined): string {
  for (const field of ['name', 'title', 'note', 'date']) {
    const value = record?.[field];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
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
  if (game) next.game = mergeGame(data.game, game as unknown as StoreData['game']);
  const keywords = adopted.get(recordKey('categoryKeywords'));
  if (keywords) next.categoryKeywords = keywords as StoreData['categoryKeywords'];
  return next;
}

const union = <T>(a: readonly T[] | undefined, b: readonly T[] | undefined): T[] => [
  ...new Set([...(b ?? []), ...(a ?? [])]),
];

/**
 * The game state is one record, so a plain replace by the newer copy would drop what the other
 * device earned in the meantime, and the dropped reward would be paid and celebrated again. The
 * lists of what was earned or bought are therefore united and earned gold is rebuilt from the united payout log; everything else
 * (equipment, the running boss, streak) follows the adopted copy.
 */
function mergeGame(local: StoreData['game'], remote: StoreData['game']): StoreData['game'] {
  const pastBosses = [...(remote.pastBosses ?? [])];
  for (const boss of local.pastBosses ?? []) {
    if (!pastBosses.some((p) => p.month === boss.month)) pastBosses.push(boss);
  }
  pastBosses.sort((a, b) => a.month.localeCompare(b.month));
  const settledMonths = union(local.settledMonths, remote.settledMonths);
  // Earned gold is rebuilt from the united payout log, so what two devices earned in parallel adds up.
  const goldBase = Math.max(local.goldBase ?? 0, remote.goldBase ?? 0);
  const goldPaid = { ...local.goldPaid, ...remote.goldPaid };
  const merged: StoreData['game'] = {
    ...remote,
    xp: Math.max(local.xp, remote.xp),
    level: Math.max(local.level, remote.level),
    goldBase,
    goldEarned: goldBase + sumPayouts(goldPaid),
    boughtItems: union(local.boughtItems, remote.boughtItems),
    goldPaid,
    completedQuests: union(local.completedQuests, remote.completedQuests),
    badges: union(local.badges, remote.badges),
    ownedItems: union(local.ownedItems, remote.ownedItems),
  };
  if (pastBosses.length > 0) merged.pastBosses = pastBosses;
  if (settledMonths.length > 0) merged.settledMonths = settledMonths;
  return merged;
}

type IdRecord = RecordValue & { id: string };

function recordsOf(data: StoreData, kind: SyncCollection): IdRecord[] {
  return (data[kind] ?? []) as unknown as IdRecord[];
}

function setCollection(data: StoreData, kind: SyncCollection, records: unknown[]): void {
  (data as unknown as Record<SyncCollection | SyncSingleton, unknown>)[kind] = records;
}

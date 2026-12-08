import { StoreData } from '../data/model';
import { AppDataDrive, DriveFile } from './google-drive';
import { Ledger } from './sync-ledger';
import { deriveKey, newSalt, openSnapshot, sealSnapshot, SyncKey } from './sync-crypto';
import { mergeSync, OverwrittenRecord, SyncFile } from './sync-merge';
import { ClockSkew, DeviceSync, devicesOf, estimateClockSkew } from './sync-report';
import { ReceiptSync } from './sync-receipts';

export const SYNC_FILE_NAME = 'kakeibo-sync.json';
const MAX_ATTEMPTS = 3;

/** Another device kept writing, or the data kept changing, through every attempt. */
export class SyncConflictError extends Error {
  constructor() {
    super('The sync file kept changing; try again');
    this.name = 'SyncConflictError';
  }
}

/** A new sync file would be encrypted with a passphrase under the minimum length. */
export class PassphraseTooShortError extends Error {
  constructor() {
    super('The passphrase is too short to protect a new sync file');
    this.name = 'PassphraseTooShortError';
  }
}

export interface RoundDeps {
  drive: AppDataDrive;
  passphrase: string;
  /**
   * Shortest passphrase allowed when this round has to create the file. An existing file opens
   * with whatever passphrase it was written with, so older, shorter passphrases keep working.
   */
  minPassphraseLength?: number;
  /** The current data of the app. */
  getData(): StoreData;
  /** Replaces the data of the app; only called when the data is still the one the merge started from. */
  setData(data: StoreData): void;
  loadLedger(): Ledger;
  saveLedger(ledger: Ledger): void;
  now(): number;
  /** This device in the device list of the file; without it no clock comparison is possible. */
  device?: { id: string; name: string };
  /** Moves receipt files along with the transactions; absent where the shell has no receipt files. */
  receipts?: ReceiptSync;
}

export interface RoundResult {
  /** Whether the merge changed the data of this device. */
  changedLocal: boolean;
  /** Local records with unsynced changes that a newer version from another device replaced. */
  overwritten: OverwrittenRecord[];
  /** Every device that has synced, newest first. */
  devices: DeviceSync[];
  /** The clock of the device that wrote the file last compared to this one; `null` if unknown. */
  clockSkew: ClockSkew | null;
}

function parseFile(json: string): SyncFile {
  const file = JSON.parse(json);
  if (file?.format !== 1 || typeof file.entries !== 'object') {
    throw new Error('The sync file in Drive is from a newer version of the app');
  }
  return { dismissedBankRefs: [], ...file } as SyncFile;
}

/**
 * One sync: read the file, merge, upload, then apply the merge to the app. The upload comes first,
 * so a failure leaves the data and the ledger as they were and the next round starts clean. A wrong
 * passphrase throws before anything is written. If another device wrote in between, or the user
 * edited meanwhile, the round starts over, at most three times.
 */
export async function runSyncRound(deps: RoundDeps): Promise<RoundResult> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const input = deps.getData();
    const file: DriveFile | null = await deps.drive.find(SYNC_FILE_NAME);
    let remote: SyncFile | null = null;
    let key: SyncKey;
    if (file) {
      const opened = await openSnapshot(deps.passphrase, await deps.drive.read(file.id));
      remote = parseFile(opened.json);
      key = opened.sync;
    } else {
      if ([...deps.passphrase.trim()].length < (deps.minPassphraseLength ?? 0)) {
        throw new PassphraseTooShortError();
      }
      key = await deriveKey(deps.passphrase, newSalt());
    }

    const portable = deps.receipts ? await deps.receipts.toPortable(input) : input;
    const merged = mergeSync({
      data: portable,
      ledger: deps.loadLedger(),
      remote,
      now: deps.now(),
      device: deps.device,
    });

    if (file && (await deps.drive.modifiedTime(file.id)) !== file.modifiedTime) continue;
    await deps.receipts?.upload(deps.drive, key, merged.file);
    const written = await deps.drive.write(
      SYNC_FILE_NAME,
      await sealSnapshot(key, JSON.stringify(merged.file)),
      file?.id,
    );

    if (deps.getData() !== input) continue;
    const next =
      merged.changedLocal && deps.receipts
        ? await deps.receipts.fromPortable(merged.data, deps.drive, key)
        : merged.data;
    if (deps.getData() !== input) continue;
    if (merged.changedLocal) deps.setData(next);
    deps.saveLedger(merged.ledger);
    const ownAt = deps.device ? merged.file.devices?.[deps.device.id]?.at : undefined;
    const clockSkew =
      file && deps.device && ownAt !== undefined
        ? estimateClockSkew(remote, deps.device.id, file.modifiedTime, ownAt, written.modifiedTime)
        : null;
    return {
      changedLocal: merged.changedLocal,
      overwritten: merged.overwritten,
      devices: devicesOf(merged.file),
      clockSkew,
    };
  }
  throw new SyncConflictError();
}

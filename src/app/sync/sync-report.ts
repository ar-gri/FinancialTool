import { DeviceStamp, OverwrittenRecord, SyncFile } from './sync-merge';

/** A clock difference above this makes last-writer-wins unreliable; the sync page warns. */
export const CLOCK_SKEW_LIMIT_MS = 5 * 60 * 1000;

/** The overwritten records kept for the list; the oldest drop out beyond this. */
export const MAX_OVERWRITTEN = 200;

/** The clock of another device compared to this one; positive when the other runs ahead. */
export interface ClockSkew {
  deviceName: string;
  ms: number;
}

export interface DeviceSync extends DeviceStamp {
  id: string;
}

/** What the sync page shows; kept across restarts. */
export interface SyncReport {
  devices: DeviceSync[];
  /** Records replaced since the user last cleared the list, oldest first. */
  overwritten: OverwrittenRecord[];
  clockSkew: ClockSkew | null;
}

export const EMPTY_REPORT: SyncReport = { devices: [], overwritten: [], clockSkew: null };

export function devicesOf(file: SyncFile): DeviceSync[] {
  return Object.entries(file.devices ?? {})
    .map(([id, stamp]) => ({ id, ...stamp }))
    .sort((a, b) => b.at - a.at);
}

/**
 * How far the clock of the device that wrote the file before this sync is ahead of this one. Both
 * devices stamp their own clock into the file and Drive stamps its own clock on the upload, so each
 * clock is compared to Drive and the two differences are subtracted. Network delay and receipt uploads
 * add to the error, normally seconds. `null` when this device wrote the file last, the file has no device list,
 * or Drive's times cannot be read.
 */
export function estimateClockSkew(
  remote: SyncFile | null,
  ownId: string,
  readModifiedTime: string,
  ownAt: number,
  writtenModifiedTime: string,
): ClockSkew | null {
  const lastId = remote?.lastWriter;
  const last = lastId ? remote?.devices?.[lastId] : undefined;
  if (!lastId || !last || lastId === ownId) return null;
  const read = Date.parse(readModifiedTime);
  const written = Date.parse(writtenModifiedTime);
  if (Number.isNaN(read) || Number.isNaN(written)) return null;
  return { deviceName: last.name, ms: last.at - read - (ownAt - written) };
}

const REPORT_KEY = 'kakeibo.sync.report';
const DEVICE_KEY = 'kakeibo.sync.device';

export function loadReport(storage: Pick<Storage, 'getItem'>): SyncReport {
  try {
    const parsed = JSON.parse(storage.getItem(REPORT_KEY) ?? 'null');
    if (!parsed || !Array.isArray(parsed.devices) || !Array.isArray(parsed.overwritten)) {
      return EMPTY_REPORT;
    }
    return { clockSkew: null, ...parsed };
  } catch {
    return EMPTY_REPORT;
  }
}

export function saveReport(storage: Pick<Storage, 'setItem'>, report: SyncReport): void {
  storage.setItem(REPORT_KEY, JSON.stringify(report));
}

export function clearReport(storage: Pick<Storage, 'removeItem'>): void {
  storage.removeItem(REPORT_KEY);
}

/** The id of this device in the sync file; made once and kept. */
export function deviceId(storage: Pick<Storage, 'getItem' | 'setItem'>): string {
  let id = storage.getItem(DEVICE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    storage.setItem(DEVICE_KEY, id);
  }
  return id;
}

/** A name for the device list, from the platform and the start of the id so two phones differ. */
export function deviceName(id: string, userAgent: string): string {
  const platform = /Android/.test(userAgent)
    ? 'Android'
    : /iPhone|iPad/.test(userAgent)
      ? 'iOS'
      : /Windows/.test(userAgent)
        ? 'Windows'
        : /Mac/.test(userAgent)
          ? 'Mac'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : 'Device';
  return `${platform} ${id.slice(0, 4)}`;
}

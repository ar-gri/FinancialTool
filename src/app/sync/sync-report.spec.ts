import { describe, expect, it } from 'vitest';
import { SyncFile } from './sync-merge';
import {
  CLOCK_SKEW_LIMIT_MS,
  deviceName,
  devicesOf,
  EMPTY_REPORT,
  estimateClockSkew,
  loadReport,
  saveReport,
} from './sync-report';

const iso = (ms: number) => new Date(ms).toISOString();

function fileWrittenBy(id: string, at: number): SyncFile {
  return {
    format: 1,
    entries: {},
    dismissedBankRefs: [],
    devices: { old: { name: 'Old', at: 1 }, [id]: { name: 'Other', at } },
    lastWriter: id,
  };
}

describe('estimateClockSkew', () => {
  const T = Date.parse('2026-12-08T10:00:00Z');

  it('is zero when both clocks agree with Drive', () => {
    const remote = fileWrittenBy('b', T);
    const skew = estimateClockSkew(remote, 'a', iso(T), T + 60_000, iso(T + 60_000));
    expect(skew).toEqual({ deviceName: 'Other', ms: 0 });
  });

  it('is positive when the other device runs ahead of Drive', () => {
    const remote = fileWrittenBy('b', T + 10 * 60_000);
    const skew = estimateClockSkew(remote, 'a', iso(T), T + 60_000, iso(T + 60_000));
    expect(skew?.ms).toBe(10 * 60_000);
    expect(skew!.ms).toBeGreaterThan(CLOCK_SKEW_LIMIT_MS);
  });

  it('subtracts the error of this device', () => {
    // Other is 10 minutes ahead of Drive, this device 4 minutes ahead: 6 minutes between them.
    const remote = fileWrittenBy('b', T + 10 * 60_000);
    const skew = estimateClockSkew(remote, 'a', iso(T), T + 60_000 + 4 * 60_000, iso(T + 60_000));
    expect(skew?.ms).toBe(6 * 60_000);
  });

  it('is unknown when this device wrote the file last', () => {
    expect(estimateClockSkew(fileWrittenBy('a', T), 'a', iso(T), T, iso(T))).toBeNull();
  });

  it('ignores a skewed device that is not the last writer', () => {
    const remote = fileWrittenBy('b', T + 3_600_000);
    remote.devices!['c'] = { name: 'C', at: T };
    remote.lastWriter = 'c';
    expect(estimateClockSkew(remote, 'a', iso(T), T, iso(T))).toEqual({ deviceName: 'C', ms: 0 });
    remote.lastWriter = 'a';
    expect(estimateClockSkew(remote, 'a', iso(T), T, iso(T))).toBeNull();
  });

  it('is unknown for a file without device list or with unreadable Drive times', () => {
    const bare: SyncFile = { format: 1, entries: {}, dismissedBankRefs: [] };
    expect(estimateClockSkew(bare, 'a', iso(T), T, iso(T))).toBeNull();
    expect(estimateClockSkew(null, 'a', iso(T), T, iso(T))).toBeNull();
    expect(estimateClockSkew(fileWrittenBy('b', T), 'a', 't1', T, 't2')).toBeNull();
  });
});

describe('devicesOf', () => {
  it('lists the newest sync first', () => {
    expect(devicesOf(fileWrittenBy('b', 500)).map((d) => d.id)).toEqual(['b', 'old']);
  });
});

describe('report storage', () => {
  it('round-trips and falls back to empty on garbage', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    expect(loadReport(storage)).toEqual(EMPTY_REPORT);
    const report = { devices: [{ id: 'a', name: 'A', at: 1 }], overwritten: [], clockSkew: null };
    saveReport(storage, report);
    expect(loadReport(storage)).toEqual(report);
    store.set([...store.keys()][0], '{"devices":3}');
    expect(loadReport(storage)).toEqual(EMPTY_REPORT);
  });
});

describe('deviceName', () => {
  it('uses the platform and the start of the id', () => {
    expect(deviceName('abcdef', 'Mozilla/5.0 (Linux; Android 14)')).toBe('Android abcd');
    expect(deviceName('abcdef', '')).toBe('Device abcd');
  });
});

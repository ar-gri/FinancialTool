import { describe, expect, it } from 'vitest';
import { STORE_VERSION, StoreData, Transaction } from '../data/model';
import { emptyGameState } from '../data/store';
import { AppDataDrive, DriveFile } from './google-drive';
import { Ledger } from './sync-ledger';
import { createReceiptSync, ReceiptFiles, sha256Hex } from './sync-receipts';
import { runSyncRound } from './sync-round';

const PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);

function tx(id: string, receipt?: string): Transaction {
  return {
    id,
    amountCents: 100,
    categoryId: 'c',
    date: '2026-12-01',
    note: '',
    source: 'manual',
    receipt,
  };
}

function data(transactions: Transaction[]): StoreData {
  return {
    version: STORE_VERSION,
    categories: [],
    transactions,
    recurring: [],
    game: emptyGameState(),
    settings: { monthlyBudgetCents: 1 },
  };
}

function fakeDrive() {
  const files = new Map<string, { file: DriveFile; text: string }>();
  let clock = 0;
  const drive: AppDataDrive = {
    list: async () => [...files.values()].map((f) => f.file),
    find: async (name) => [...files.values()].find((f) => f.file.name === name)?.file ?? null,
    read: async (id) => files.get(id)!.text,
    async write(name, text, id) {
      const fileId = id ?? `f${files.size}`;
      const file = { id: fileId, name, modifiedTime: `t${++clock}` };
      files.set(fileId, { file, text });
      return file;
    },
    remove: async (id) => void files.delete(id),
    modifiedTime: async (id) => files.get(id)!.file.modifiedTime,
  };
  return { drive, files };
}

/** One phone: its data, its receipt files and its ledger. */
function phone(
  drive: AppDataDrive,
  initial: Transaction[],
  stored: Record<string, Uint8Array> = {},
) {
  const storage = new Map<string, string>();
  const local = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
  };
  const saved: { bytes: Uint8Array; mime: string; path: string }[] = [];
  const files: ReceiptFiles = {
    async read(path) {
      if (!(path in stored)) throw new Error('missing');
      return { bytes: stored[path], mimeType: 'image/png' };
    },
    async save(bytes, mime) {
      const path = `receipts/new-${saved.length}.png`;
      stored[path] = bytes;
      saved.push({ bytes, mime, path });
      return path;
    },
  };
  const p = {
    data: data(initial),
    ledger: {} as Ledger,
    time: 1000,
    saved,
    stored,
    run: () =>
      runSyncRound({
        drive,
        passphrase: 'pw',
        getData: () => p.data,
        setData: (d) => (p.data = d),
        loadLedger: () => p.ledger,
        saveLedger: (l) => (p.ledger = l),
        now: () => (p.time += 1000),
        receipts: createReceiptSync(files, local),
      }),
  };
  return p;
}

describe('receipt sync', () => {
  it('sends a receipt to the other phone under a new local path', async () => {
    const { drive } = fakeDrive();
    const a = phone(drive, [tx('t1', 'receipts/a.png')], { 'receipts/a.png': PNG });
    const b = phone(drive, []);
    await a.run();
    await b.run();
    const received = b.data.transactions[0];
    expect(received.receipt).toBe('receipts/new-0.png');
    expect(b.stored[received.receipt!]).toEqual(PNG);
    expect(b.saved[0].mime).toBe('image/png');
  });

  it('keeps the local path on the phone that owns the file and does not call it an edit', async () => {
    const { drive } = fakeDrive();
    const a = phone(drive, [tx('t1', 'receipts/a.png')], { 'receipts/a.png': PNG });
    await a.run();
    await a.run();
    expect(a.data.transactions[0].receipt).toBe('receipts/a.png');
    expect(a.saved).toHaveLength(0);
  });

  it('stores the receipt sealed, not as plain image bytes, and uploads it once', async () => {
    const { drive, files } = fakeDrive();
    const a = phone(drive, [tx('t1', 'receipts/a.png')], { 'receipts/a.png': PNG });
    await a.run();
    const hash = await sha256Hex(PNG);
    const stored = [...files.values()].find((f) => f.file.name === `r-${hash}`)!;
    expect(stored.text).not.toContain('iVBOR');
    const writes = stored.file.modifiedTime;
    await a.run();
    expect([...files.values()].find((f) => f.file.name === `r-${hash}`)!.file.modifiedTime).toBe(
      writes,
    );
  });

  it('does not spread a receipt removal when a local file is unreadable', async () => {
    const { drive } = fakeDrive();
    const a = phone(drive, [tx('t1', 'receipts/gone.png')], {});
    const b = phone(drive, []);
    await a.run();
    await b.run();
    expect(b.data.transactions[0].receipt).toBeUndefined();
    await a.run();
    expect(a.data.transactions[0].receipt).toBe('receipts/gone.png');
  });

  it('still brings the transaction when its receipt file is missing in Drive', async () => {
    const { drive, files } = fakeDrive();
    const a = phone(drive, [tx('t1', 'receipts/a.png')], { 'receipts/a.png': PNG });
    await a.run();
    for (const [id, f] of files) if (f.file.name.startsWith('r-')) files.delete(id);
    const b = phone(drive, []);
    await b.run();
    expect(b.data.transactions.map((t) => t.id)).toEqual(['t1']);
    expect(b.data.transactions[0].receipt).toBeUndefined();
  });
});

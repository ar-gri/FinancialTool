import { describe, expect, it } from 'vitest';
import { STORE_VERSION, StoreData, Transaction } from '../data/model';
import { emptyGameState } from '../data/store';
import { AppDataDrive, DriveFile } from './google-drive';
import { WrongPassphraseError } from './sync-crypto';
import { Ledger } from './sync-ledger';
import {
  PassphraseTooShortError,
  runSyncRound,
  SYNC_FILE_NAME,
  SyncConflictError,
} from './sync-round';

function tx(id: string, amountCents = 100): Transaction {
  return { id, amountCents, categoryId: 'c', date: '2026-12-01', note: '', source: 'manual' };
}

function data(transactions: Transaction[] = []): StoreData {
  return {
    version: STORE_VERSION,
    categories: [],
    transactions,
    recurring: [],
    game: emptyGameState(),
    settings: { monthlyBudgetCents: 1 },
  };
}

/** A Drive in memory shared by two devices. `hook` runs before each write, to simulate a race. */
function fakeDrive() {
  const files = new Map<string, { file: DriveFile; text: string }>();
  let clock = 0;
  const state = { writes: 0, beforeWrite: (): void => {} };
  const drive: AppDataDrive = {
    async list() {
      return [...files.values()].map((f) => f.file);
    },
    async find(name) {
      return [...files.values()].find((f) => f.file.name === name)?.file ?? null;
    },
    async read(id) {
      return files.get(id)!.text;
    },
    async write(name, text, id) {
      state.beforeWrite();
      state.writes++;
      const fileId = id ?? `f${files.size}`;
      const file = { id: fileId, name, modifiedTime: `t${++clock}` };
      files.set(fileId, { file, text });
      return file;
    },
    async remove(id) {
      files.delete(id);
    },
    async modifiedTime(id) {
      return files.get(id)!.file.modifiedTime;
    },
  };
  return { drive, files, state };
}

function device(drive: AppDataDrive, initial: StoreData, passphrase = 'pw', id = 'dev') {
  const d = {
    data: initial,
    ledger: {} as Ledger,
    time: 1000,
    run: () =>
      runSyncRound({
        drive,
        passphrase,
        getData: () => d.data,
        setData: (next) => (d.data = next),
        loadLedger: () => d.ledger,
        saveLedger: (l) => (d.ledger = l),
        now: () => (d.time += 1000),
        device: { id, name: `Name ${id}` },
      }),
  };
  return d;
}

describe('runSyncRound', () => {
  it('creates the encrypted sync file on the first round', async () => {
    const { drive, files } = fakeDrive();
    await device(drive, data([tx('t1')])).run();
    const stored = [...files.values()][0];
    expect(stored.file.name).toBe(SYNC_FILE_NAME);
    expect(stored.text).not.toContain('t1');
  });

  it('brings a transaction from one device to the other and back after an edit', async () => {
    const { drive } = fakeDrive();
    const a = device(drive, data([tx('t1')]));
    const b = device(drive, data());
    await a.run();
    expect((await b.run()).changedLocal).toBe(true);
    expect(b.data.transactions).toEqual([tx('t1')]);
    b.data = data([tx('t1', 5)]);
    await b.run();
    await a.run();
    expect(a.data.transactions[0].amountCents).toBe(5);
  });

  it('reports the devices that synced and the records another device replaced', async () => {
    const { drive } = fakeDrive();
    const a = device(drive, data([tx('t1')]), 'pw', 'a');
    const b = device(drive, data(), 'pw', 'b');
    await a.run();
    await b.run();
    // B's clock runs far ahead, so its edit is stamped later than A's later edit.
    b.time = 100_000;
    b.data = data([tx('t1', 222)]);
    await b.run();
    a.data = data([tx('t1', 111)]);
    const result = await a.run();
    expect(a.data.transactions[0].amountCents).toBe(222);
    expect(result.overwritten.map((o) => [o.key, o.change])).toEqual([
      ['transactions:t1', 'replaced'],
    ]);
    expect(result.devices.map((d) => d.id).sort()).toEqual(['a', 'b']);
    expect(result.clockSkew).toBeNull(); // the fake Drive has no real times
  });

  it('rewrites the file with a fresh IV each round, content unchanged', async () => {
    const { drive, state } = fakeDrive();
    const a = device(drive, data([tx('t1')]));
    await a.run();
    const before = state.writes;
    await a.run();
    expect(state.writes).toBe(before + 1); // the file is rewritten with a fresh IV, content unchanged
  });

  it('rejects a wrong passphrase and leaves the file and the data alone', async () => {
    const { drive, files, state } = fakeDrive();
    await device(drive, data([tx('t1')]), 'right').run();
    const before = [...files.values()][0].text;
    const writes = state.writes;
    const intruder = device(drive, data([tx('x')]), 'wrong');
    await expect(intruder.run()).rejects.toBeInstanceOf(WrongPassphraseError);
    expect([...files.values()][0].text).toBe(before);
    expect(state.writes).toBe(writes);
    expect(intruder.data.transactions).toEqual([tx('x')]);
  });

  it('refuses to create a file with a passphrase under the minimum', async () => {
    const { drive, files } = fakeDrive();
    await expect(
      runSyncRound({
        drive,
        passphrase: ' short ',
        minPassphraseLength: 12,
        getData: () => data(),
        setData: () => {},
        loadLedger: () => ({}),
        saveLedger: () => {},
        now: () => 1,
      }),
    ).rejects.toBeInstanceOf(PassphraseTooShortError);
    expect(files.size).toBe(0);
  });

  it('opens an existing file with a short passphrase', async () => {
    const { drive } = fakeDrive();
    await device(drive, data([tx('t1')]), 'old').run();
    const local = data();
    await expect(
      runSyncRound({
        drive,
        passphrase: 'old',
        minPassphraseLength: 12,
        getData: () => local,
        setData: () => {},
        loadLedger: () => ({}),
        saveLedger: () => {},
        now: () => 1,
      }),
    ).resolves.toBeDefined();
  });

  it('carries a reset to the other device as deletions, keeping what was kept', async () => {
    const { drive } = fakeDrive();
    const a = device(drive, data([tx('t1'), tx('t2')]));
    const b = device(drive, data());
    await a.run();
    await b.run();
    a.data = { ...a.data, transactions: [] };
    await a.run();
    await b.run();
    expect(b.data.transactions).toEqual([]);
    expect(b.data.settings.monthlyBudgetCents).toBe(1);
  });

  it('starts over when another device wrote during the round', async () => {
    const { drive } = fakeDrive();
    const plain = { ...drive };
    const a = device(plain, data([tx('t1')]));
    const b = device(drive, data());
    await a.run();
    await b.run();
    const c = device(plain, data([tx('t2')]));
    const original = drive.modifiedTime;
    let first = true;
    drive.modifiedTime = async (id) => {
      // Another device writes after b read the file but before b checks its time.
      if (first) {
        first = false;
        await c.run();
      }
      return original(id);
    };
    b.data = data([tx('t1'), tx('t3')]);
    await b.run();
    expect(b.data.transactions.map((t) => t.id).sort()).toEqual(['t1', 't2', 't3']);
  });

  it('gives up with a conflict error when the file keeps changing', async () => {
    const { drive } = fakeDrive();
    const plain = { ...drive };
    const a = device(drive, data([tx('t1')]));
    await a.run();
    const other = device(plain, data());
    let n = 0;
    const original = drive.modifiedTime;
    drive.modifiedTime = async (id) => {
      await other.run();
      n++;
      return `${await original(id)}-${n}`;
    };
    await expect(a.run()).rejects.toBeInstanceOf(SyncConflictError);
  });

  it('does not overwrite an edit the user made while the round ran', async () => {
    const { drive, state } = fakeDrive();
    const a = device(drive, data());
    const b = device(drive, data([tx('t1')]));
    await b.run();
    let edited = false;
    state.beforeWrite = () => {
      if (edited) return;
      edited = true;
      a.data = data([tx('mine')]);
    };
    await a.run();
    expect(a.data.transactions.map((t) => t.id).sort()).toEqual(['mine', 't1']);
  });
});

import { describe, expect, it } from 'vitest';
import { STORE_VERSION, StoreData, Transaction } from '../data/model';
import { emptyGameState } from '../data/store';
import { hashRecord, Ledger, TOMBSTONE_MS } from './sync-ledger';
import { mergeSync, SyncFile } from './sync-merge';

const DAY = 24 * 60 * 60 * 1000;

function tx(id: string, amountCents = 100): Transaction {
  return {
    id,
    amountCents,
    categoryId: 'c1',
    date: '2026-12-01',
    note: '',
    source: 'manual',
  };
}

function data(transactions: Transaction[] = []): StoreData {
  return {
    version: STORE_VERSION,
    categories: [],
    transactions,
    recurring: [],
    game: emptyGameState(),
    settings: { monthlyBudgetCents: 100000, theme: 'dark', language: 'de' },
  };
}

/** One device: its data and ledger, synced through a shared file. */
function device(initial: StoreData) {
  return { data: initial, ledger: {} as Ledger };
}

function sync(d: ReturnType<typeof device>, remote: SyncFile | null, now: number): SyncFile {
  const result = mergeSync({ data: d.data, ledger: d.ledger, remote, now });
  d.data = result.data;
  d.ledger = result.ledger;
  return result.file;
}

function mergeOf(d: ReturnType<typeof device>, remote: SyncFile | null, now: number) {
  const result = mergeSync({ data: d.data, ledger: d.ledger, remote, now });
  d.data = result.data;
  d.ledger = result.ledger;
  return result;
}

/**
 * A and B both know t1. B's clock runs ahead, so its change is stamped later than A's change,
 * which A detects at its own, earlier `now`. A's unsynced change then loses.
 */
function knownByBoth() {
  const a = device(data([tx('t1')]));
  const b = device(data());
  const file = sync(a, null, 1000);
  sync(b, file, 2000);
  return { a, b, file };
}

describe('mergeSync summary', () => {
  it('lists a local edit that a newer edit from the other device replaced', () => {
    const { a, b, file } = knownByBoth();
    b.data = data([tx('t1', 222)]);
    const newer = sync(b, file, 9000);
    a.data = data([tx('t1', 111)]);
    const result = mergeOf(a, newer, 3500);
    expect(a.data.transactions[0].amountCents).toBe(222);
    expect(result.overwritten).toEqual([
      {
        key: 'transactions:t1',
        kind: 'transactions',
        change: 'replaced',
        localAt: 3500,
        remoteAt: 9000,
        label: '2026-12-01',
      },
    ]);
  });

  it('does not list a plain update without a local change', () => {
    const { a, b, file } = knownByBoth();
    b.data = data([tx('t1', 222)]);
    const newer = sync(b, file, 9000);
    expect(mergeOf(a, newer, 3500).overwritten).toEqual([]);
    expect(a.data.transactions[0].amountCents).toBe(222);
  });

  it('lists a local edit that a newer deletion removed', () => {
    const { a, b, file } = knownByBoth();
    b.data = data();
    const newer = sync(b, file, 9000);
    a.data = data([tx('t1', 111)]);
    const result = mergeOf(a, newer, 3500);
    expect(a.data.transactions).toEqual([]);
    expect(result.overwritten.map((o) => [o.key, o.change])).toEqual([
      ['transactions:t1', 'removed'],
    ]);
  });

  it('does not list the defaults of a fresh install that the file replaces', () => {
    const a = device(data([tx('t1')]));
    const file = sync(a, null, 1000);
    const fresh = device(data());
    fresh.data.settings = { monthlyBudgetCents: 5, theme: 'dark', language: 'de' };
    expect(mergeOf(fresh, file, 2000).overwritten).toEqual([]);
  });

  it('does not list a local record that won', () => {
    const { a, b, file } = knownByBoth();
    b.data = data([tx('t1', 5)]);
    const older = sync(b, file, 2500);
    a.data = data([tx('t1', 7)]);
    expect(mergeOf(a, older, 3500).overwritten).toEqual([]);
    expect(a.data.transactions[0].amountCents).toBe(7);
  });

  it('writes this device into the device list and keeps the others', () => {
    const a = device(data());
    const first = mergeSync({
      data: a.data,
      ledger: a.ledger,
      remote: null,
      now: 1000,
      device: { id: 'a', name: 'Android a1' },
    });
    const second = mergeSync({
      data: data(),
      ledger: {},
      remote: first.file,
      now: 2000,
      device: { id: 'b', name: 'Windows b2' },
    });
    expect(second.file.devices).toEqual({
      a: { name: 'Android a1', at: 1000 },
      b: { name: 'Windows b2', at: 2000 },
    });
  });

  it('leaves the file without a device list when no device is given', () => {
    expect(sync(device(data()), null, 1000).devices).toBeUndefined();
  });
});

describe('mergeSync', () => {
  it('uploads local records when no file exists', () => {
    const a = device(data([tx('t1')]));
    const file = sync(a, null, 1000);
    expect(file.entries['transactions:t1'].value).toEqual(tx('t1'));
    expect(a.ledger['transactions:t1'].base).toBe(a.ledger['transactions:t1'].hash);
  });

  it('adds records from the file that this device lacks', () => {
    const a = device(data([tx('t1')]));
    const file = sync(a, null, 1000);
    const b = device(data());
    sync(b, file, 2000);
    expect(b.data.transactions).toEqual([tx('t1')]);
  });

  it('carries an edit to the other device', () => {
    const a = device(data([tx('t1')]));
    const b = device(data());
    let file = sync(a, null, 1000);
    sync(b, file, 2000);
    a.data = data([tx('t1', 999)]);
    file = sync(a, file, 3000);
    sync(b, file, 4000);
    expect(b.data.transactions[0].amountCents).toBe(999);
  });

  it('carries the split of a transaction to the other device', () => {
    const a = device(data([tx('t1', 1000)]));
    const b = device(data());
    let file = sync(a, null, 1000);
    sync(b, file, 2000);
    const splits = [
      { categoryId: 'c1', amountCents: 600 },
      { categoryId: 'c2', amountCents: 400 },
    ];
    a.data = data([{ ...tx('t1', 1000), splits }]);
    file = sync(a, file, 3000);
    sync(b, file, 4000);
    expect(b.data.transactions[0].splits).toEqual(splits);
  });

  it('carries a deletion to the other device', () => {
    const a = device(data([tx('t1'), tx('t2')]));
    const b = device(data());
    let file = sync(a, null, 1000);
    sync(b, file, 2000);
    a.data = data([tx('t2')]);
    file = sync(a, file, 3000);
    expect(file.entries['transactions:t1'].deleted).toBe(true);
    sync(b, file, 4000);
    expect(b.data.transactions.map((t) => t.id)).toEqual(['t2']);
  });

  it('lets the later change win when one device deletes and the other edits', () => {
    const a = device(data([tx('t1')]));
    const b = device(data());
    let file = sync(a, null, 1000);
    sync(b, file, 2000);
    // B edits at 5000, A deleted at 3000 and synced first: the edit is newer and survives.
    a.data = data();
    file = sync(a, file, 3000);
    b.data = data([tx('t1', 777)]);
    file = sync(b, file, 5000);
    sync(a, file, 6000);
    expect(a.data.transactions.map((t) => t.amountCents)).toEqual([777]);
    // The reverse: A deletes later than B's edit.
    const c = device(data([tx('t9')]));
    const d = device(data());
    let f2 = sync(c, null, 1000);
    sync(d, f2, 2000);
    d.data = data([tx('t9', 5)]);
    f2 = sync(d, f2, 3000);
    c.data = data();
    f2 = sync(c, f2, 4000);
    sync(d, f2, 5000);
    expect(d.data.transactions).toEqual([]);
  });

  it('does not bring back a record whose tombstone expired on a device that was offline', () => {
    const a = device(data([tx('t1')]));
    const b = device(data());
    let file = sync(a, null, 1000);
    sync(b, file, 2000);
    a.data = data();
    file = sync(a, file, 3000);
    // Long after, the tombstone is dropped from the file by a later sync.
    file = sync(a, file, 3000 + TOMBSTONE_MS + DAY);
    expect(file.entries['transactions:t1']).toBeUndefined();
    sync(b, file, 3000 + TOMBSTONE_MS + 2 * DAY);
    expect(b.data.transactions).toEqual([]);
  });

  it('keeps a record the offline device changed although the file purged it', () => {
    const a = device(data([tx('t1')]));
    const b = device(data());
    let file = sync(a, null, 1000);
    sync(b, file, 2000);
    a.data = data();
    file = sync(a, file, 3000);
    file = sync(a, file, 3000 + TOMBSTONE_MS + DAY);
    b.data = data([tx('t1', 42)]);
    file = sync(b, file, 3000 + TOMBSTONE_MS + 2 * DAY);
    expect(file.entries['transactions:t1'].value?.['amountCents']).toBe(42);
  });

  it('does not report a change when both sides are equal', () => {
    const a = device(data([tx('t1')]));
    const file = sync(a, null, 1000);
    const b = device(data([tx('t1')]));
    const result = mergeSync({ data: b.data, ledger: b.ledger, remote: file, now: 2000 });
    expect(result.changedLocal).toBe(false);
  });

  it('keeps theme and language of this device when settings arrive', () => {
    const a = device(data());
    a.data.settings = { monthlyBudgetCents: 555, theme: 'light', language: 'en' };
    const file = sync(a, null, 1000);
    const b = device(data());
    sync(b, file, 2000);
    expect(b.data.settings).toEqual({ monthlyBudgetCents: 555, theme: 'dark', language: 'de' });
  });

  it('unites the dismissed bank references', () => {
    const a = device({ ...data(), dismissedBankRefs: ['x'] });
    const b = device({ ...data(), dismissedBankRefs: ['y'] });
    const file = sync(a, null, 1000);
    sync(b, file, 2000);
    expect(b.data.dismissedBankRefs?.sort()).toEqual(['x', 'y']);
  });

  it('unites the dismissed recurring proposals', () => {
    const a = device({ ...data(), dismissedRecurring: ['netflix'] });
    const b = device({ ...data(), dismissedRecurring: ['adac'] });
    const file = sync(a, null, 1000);
    sync(b, file, 2000);
    expect(b.data.dismissedRecurring?.sort()).toEqual(['adac', 'netflix']);
  });

  it('hashes equal records equally whatever the key order', () => {
    expect(hashRecord({ a: 1, b: 2 })).toBe(hashRecord({ b: 2, a: 1 }));
    expect(hashRecord({ a: 1 })).not.toBe(hashRecord({ a: 2 }));
  });

  it('keeps all local data and uploads it when the sync file has disappeared', () => {
    const a = device(data([tx('t1'), tx('t2')]));
    const file = sync(a, null, 1000);
    expect(Object.keys(file.entries)).toContain('transactions:t1');
    const again = mergeSync({ data: a.data, ledger: a.ledger, remote: null, now: 2000 });
    expect(again.changedLocal).toBe(false);
    expect(again.data.transactions.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(Object.keys(again.file.entries)).toContain('transactions:t2');
  });

  it('collapses categories that two devices created in different languages', () => {
    const cat = (id: string, name: string) => ({
      id,
      name,
      icon: 'more',
      color: '#fff',
      monthlyLimitCents: null,
      variable: true,
    });
    const a = device({ ...data(), categories: [cat('a1', 'Other')] });
    const b = device({ ...data(), categories: [cat('b1', 'Sonstiges')] });
    const file = sync(a, null, 1000);
    sync(b, file, 2000);
    expect(b.data.categories.map((c) => [c.id, c.name])).toEqual([['a1', 'Sonstiges']]);

    // Later rounds carry the collapse through the file without bringing the twin back.
    const file2 = sync(b, file, 3000);
    sync(a, file2, 4000);
    const file3 = sync(b, file2, 5000);
    const last = mergeSync({ data: a.data, ledger: a.ledger, remote: file3, now: 6000 });
    expect(a.data.categories).toEqual(b.data.categories);
    expect(a.data.categories.map((c) => c.id)).toEqual(['a1']);
    expect(last.data.categories.map((c) => c.id)).toEqual(['a1']);
    expect(last.changedLocal).toBe(false);
  });

  it('collapses a bank booking that two devices created under different ids', () => {
    const booked = (id: string): Transaction => ({
      ...tx(id),
      source: 'import',
      externalId: 'ref-1',
    });
    const a = device(data([booked('a-id')]));
    const b = device(data([booked('b-id')]));
    const fromA = sync(a, null, 1000);
    const firstB = sync(b, fromA, 2000);
    expect(b.data.transactions.map((t) => t.id)).toEqual(['a-id']);
    const fromB = sync(b, firstB, 3000);
    sync(a, fromB, 4000);
    expect(a.data.transactions.map((t) => t.id)).toEqual(['a-id']);
    expect(fromB.entries['transactions:b-id']?.deleted).toBe(true);
  });
});

describe('mergeSync game state', () => {
  const withGame = (game: Partial<StoreData['game']>): StoreData => ({
    ...data(),
    game: { ...emptyGameState(), ...game },
  });

  it('keeps earned rewards when the other device wrote a game state without them', () => {
    const a = device(withGame({}));
    const b = device(withGame({}));
    const file = sync(a, null, 1000);
    sync(b, file, 2000);
    // A earns a quest; B writes later without knowing it.
    a.data = withGame({ xp: 100, level: 3, completedQuests: ['comeback'], badges: ['x'] });
    sync(a, file, 3000);
    b.data = withGame({ xp: 40, level: 2, ownedItems: ['crown'] });
    const newer = sync(b, file, 9000);
    mergeOf(a, newer, 9500);
    expect(a.data.game).toMatchObject({
      xp: 100,
      level: 3,
      completedQuests: ['comeback'],
      badges: ['x'],
      ownedItems: ['crown'],
    });
  });

  it('adds up gold both devices earned in parallel and keeps every purchase', () => {
    const shared = { goldBase: 100, goldEarned: 100 };
    const a = device(withGame(shared));
    const b = device(withGame(shared));
    const file = sync(a, null, 1000);
    sync(b, file, 2000);
    a.data = withGame({
      ...shared,
      goldEarned: 150,
      goldPaid: { 'quest:a': 50 },
      ownedItems: ['hachimaki'],
      boughtItems: ['hachimaki'],
    });
    sync(a, file, 3000);
    b.data = withGame({
      ...shared,
      goldEarned: 200,
      goldPaid: { 'goal:g1': 100 },
      boughtItems: ['scarf'],
    });
    const newer = sync(b, file, 9000);
    mergeOf(a, newer, 9500);
    expect(a.data.game).toMatchObject({
      goldBase: 100,
      goldEarned: 250,
      ownedItems: ['hachimaki'],
    });
    expect(a.data.game.goldPaid).toEqual({ 'quest:a': 50, 'goal:g1': 100 });
    expect([...a.data.game.boughtItems].sort()).toEqual(['hachimaki', 'scarf']);
  });

  it('counts a payout both devices made once', () => {
    const a = device(withGame({ goldEarned: 50, goldPaid: { 'quest:a': 50 } }));
    const b = device(withGame({ goldEarned: 50, goldPaid: { 'quest:a': 50 } }));
    const file = sync(a, null, 1000);
    mergeOf(b, sync(b, file, 2000), 2500);
    expect(b.data.game.goldEarned).toBe(50);
  });

  it('converges: both devices end with the united state and no further change', () => {
    const a = device(withGame({ xp: 100, completedQuests: ['comeback'] }));
    const b = device(withGame({ xp: 10, completedQuests: ['other'] }));
    let file = sync(a, null, 1000);
    file = sync(b, file, 2000);
    file = sync(a, file, 3000);
    file = sync(b, file, 4000);
    sync(a, file, 5000);
    expect(a.data.game.completedQuests.sort()).toEqual(['comeback', 'other']);
    expect(b.data.game.completedQuests.sort()).toEqual(['comeback', 'other']);
    expect(a.data.game.xp).toBe(100);
    expect(b.data.game.xp).toBe(100);
    expect(mergeOf(b, file, 6000).changedLocal).toBe(false);
  });
});

describe('mergeSync reflections', () => {
  it('carries a reflection to the other device', () => {
    const reflection = {
      id: '2026-11',
      status: 'done' as const,
      nextGoal: 'Save',
      updatedAt: '2026-12-01',
    };
    const a = device({ ...data(), reflections: [reflection] });
    const b = device(data());
    const file = sync(a, null, 1000);
    sync(b, file, 2000);
    expect(b.data.reflections).toEqual([reflection]);
  });

  it('carries quiz guesses and mood to the other device', () => {
    const reflection = {
      id: '2026-11',
      status: 'done' as const,
      guesses: { food: 12000 },
      mood: 4 as const,
      updatedAt: '2026-12-01',
    };
    const a = device({ ...data(), reflections: [reflection] });
    const b = device(data());
    sync(b, sync(a, null, 1000), 2000);
    expect(b.data.reflections).toEqual([reflection]);
  });

  it('lets the newer of two finished reflections of the same month win on both devices', () => {
    const base = { id: '2026-11', status: 'done' as const, updatedAt: '2026-12-01' };
    const a = device({ ...data(), reflections: [{ ...base, nextGoal: 'from A' }] });
    const b = device({ ...data(), reflections: [{ ...base, nextGoal: 'from B' }] });
    const fileA = sync(a, null, 1000);
    const fileB = sync(b, fileA, 2000);
    sync(a, fileB, 3000);
    expect(a.data.reflections).toHaveLength(1);
    expect(b.data.reflections).toEqual(a.data.reflections);
  });
});

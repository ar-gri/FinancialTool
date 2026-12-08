import { TestBed } from '@angular/core/testing';
import { StorageBridge, STORAGE } from '../data/storage';
import { Store } from '../data/store';
import {
  BankTransaction,
  COMDIRECT,
  ComdirectFetchResult,
  ComdirectStatus,
} from './comdirect-bridge';
import { ComdirectSync, SYNC_INTERVAL_MS } from './comdirect-sync';
import { KEEP_ALIVE } from '../platform/keep-alive';

const row = (reference: string, amountCents: number): BankTransaction => ({
  reference,
  bookingDate: '2026-11-30',
  amountCents,
  payee: 'REWE',
  purpose: '',
});

async function setup(
  state: 'active' | 'signed-out' | 'locked' | 'expired' = 'active',
  bridgeless = false,
) {
  const fetchTransactions = vi.fn(async (_days: number): Promise<ComdirectFetchResult> => ({
    ok: true,
    rows: [row('r1', -500)],
    balanceCents: 123456,
  }));
  const bridge = {
    status: vi.fn(async () => ({
      ok: true as const,
      status: { state, sessionExpiresAt: null } as ComdirectStatus,
    })),
    fetchTransactions,
  };
  const keepAlive = {
    start: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    notify: vi.fn(async () => undefined),
  };
  const storage: StorageBridge = { load: async () => null, save: async () => undefined };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: storage },
      { provide: COMDIRECT, useValue: bridgeless ? null : bridge },
      { provide: KEEP_ALIVE, useValue: keepAlive },
    ],
  });
  const store = TestBed.inject(Store);
  await store.init();
  store.addCategory({ name: 'Other', icon: '他', color: '#888888' });
  return { sync: TestBed.inject(ComdirectSync), store, fetchTransactions, keepAlive };
}

describe('ComdirectSync', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('books nothing and fetches one day until the user chose a window', async () => {
    const { sync, store, fetchTransactions } = await setup();
    await sync.start();
    await vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS);
    expect(fetchTransactions.mock.calls.map((c) => c[0])).toEqual([1, 1]);
    expect(store.transactions()).toHaveLength(0);
    expect(sync.lastResult()).toBeNull();
  });

  it('keeps syncing for users who already hold synced rows', async () => {
    const { sync, store, fetchTransactions } = await setup();
    store.importBankTransactions([row('old', -100)]);
    await sync.start();
    expect(fetchTransactions).toHaveBeenCalledWith(90);
  });

  it('syncs at start with a stored session and books the rows', async () => {
    const { sync, store, fetchTransactions } = await setup();
    store.setComdirectWindowDays(90);
    await sync.start();
    expect(fetchTransactions).toHaveBeenCalledWith(90);
    expect(store.transactions()).toHaveLength(1);
    expect(sync.lastResult()).toEqual({
      purchases: 1,
      deposits: 0,
      needCategory: 0,
      conflicts: [],
    });
    expect(sync.lastSyncAt()).not.toBeNull();
  });

  it('stops the periodic sync and drops a running sync result on reset', async () => {
    const { sync, store, fetchTransactions } = await setup();
    store.setComdirectWindowDays(90);
    let finish!: (r: ComdirectFetchResult) => void;
    fetchTransactions.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const running = sync.start();
    await vi.advanceTimersByTimeAsync(0);
    sync.reset();
    finish({ ok: true, rows: [row('r2', -300)], balanceCents: null });
    await running;
    expect(store.transactions()).toHaveLength(0);
    expect(sync.syncing()).toBe(false);
    await vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS * 2);
    expect(fetchTransactions).toHaveBeenCalledTimes(1);
  });

  it('does nothing at start without an active session or without the bridge', async () => {
    const signedOut = await setup('signed-out');
    await signedOut.sync.start();
    expect(signedOut.fetchTransactions).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const none = await setup('active', true);
    await none.sync.start();
    await none.sync.sync();
    expect(none.fetchTransactions).not.toHaveBeenCalled();
    expect(none.sync.available()).toBe(false);
  });

  it('syncs again every interval and sends the chosen window', async () => {
    const { sync, store, fetchTransactions } = await setup();
    store.setComdirectWindowDays(30);
    await sync.start();
    await vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS);
    await vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS);
    expect(fetchTransactions.mock.calls.map((c) => c[0])).toEqual([30, 30, 30]);
    expect(store.transactions()).toHaveLength(1);
  });

  it('keeps the account balance from the last fetch, even before a window was chosen', async () => {
    const { sync, fetchTransactions } = await setup();
    expect(sync.balanceCents()).toBeNull();
    await sync.start();
    expect(sync.balanceCents()).toBe(123456);
    fetchTransactions.mockResolvedValueOnce({ ok: true, rows: [], balanceCents: null });
    await sync.sync();
    expect(sync.balanceCents()).toBeNull();
  });

  it('drops the balance when the session ends', async () => {
    const { sync, fetchTransactions } = await setup();
    await sync.start();
    fetchTransactions.mockResolvedValueOnce({ ok: false, code: 'SESSION_EXPIRED', message: '' });
    await sync.sync();
    expect(sync.balanceCents()).toBeNull();
  });

  it('forgets the balance on reset', async () => {
    const { sync } = await setup();
    await sync.start();
    sync.reset();
    expect(sync.balanceCents()).toBeNull();
  });

  it('stops the timer and asks for a sign-in when the session is gone', async () => {
    const { sync, fetchTransactions } = await setup();
    await sync.start();
    fetchTransactions.mockResolvedValueOnce({
      ok: false,
      code: 'SESSION_EXPIRED',
      message: 'expired',
    });
    await vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS);
    expect(sync.needsSignIn()).toBe(true);
    expect(sync.error()).toBeNull();
    await vi.advanceTimersByTimeAsync(3 * SYNC_INTERVAL_MS);
    expect(fetchTransactions).toHaveBeenCalledTimes(2);
    await sync.signedIn();
    expect(sync.needsSignIn()).toBe(false);
    expect(fetchTransactions).toHaveBeenCalledTimes(3);
  });

  it('stops and waits when the vault is locked', async () => {
    const { sync, fetchTransactions } = await setup();
    await sync.start();
    fetchTransactions.mockResolvedValueOnce({ ok: false, code: 'LOCKED', message: 'locked' });
    await vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS);
    expect(sync.needsSignIn()).toBe(true);
    expect(sync.needsUnlock()).toBe(true);
    expect(sync.error()).toBeNull();
    await vi.advanceTimersByTimeAsync(3 * SYNC_INTERVAL_MS);
    expect(fetchTransactions).toHaveBeenCalledTimes(2);
  });

  it('asks for a sign-in at start when the session ended while the app was closed', async () => {
    const { sync, fetchTransactions } = await setup('expired');
    await sync.start();
    expect(sync.needsSignIn()).toBe(true);
    expect(fetchTransactions).not.toHaveBeenCalled();
  });

  it('does not raise a sign-in notice at start when no session was ever made', async () => {
    const { sync } = await setup('signed-out');
    await sync.start();
    expect(sync.needsSignIn()).toBe(false);
  });

  it('does not start the Android keep-alive before the user said yes', async () => {
    const { sync, keepAlive } = await setup();
    await sync.start();
    expect(keepAlive.start).not.toHaveBeenCalled();
  });

  it('starts and stops the keep-alive when the user switches it', async () => {
    const { sync, keepAlive } = await setup();
    await sync.start();
    sync.setBackground(true);
    expect(keepAlive.start).toHaveBeenCalledTimes(1);
    sync.setBackground(false);
    expect(keepAlive.stop).toHaveBeenCalled();
  });

  it('starts the Android keep-alive with a session and stops it when the session is gone', async () => {
    const { sync, store, fetchTransactions, keepAlive } = await setup();
    store.setComdirectBackground(true);
    await sync.start();
    expect(keepAlive.start).toHaveBeenCalledTimes(1);
    fetchTransactions.mockResolvedValueOnce({ ok: false, code: 'SESSION_EXPIRED', message: '' });
    await vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS);
    expect(keepAlive.stop).toHaveBeenCalled();
    expect(keepAlive.notify).not.toHaveBeenCalled();
  });

  it('notifies through the system when the session ends while the app is in the background', async () => {
    const { sync, store, fetchTransactions, keepAlive } = await setup();
    store.setComdirectBackground(true);
    await sync.start();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    fetchTransactions.mockResolvedValueOnce({ ok: false, code: 'SESSION_EXPIRED', message: '' });
    await vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS);
    expect(keepAlive.notify).toHaveBeenCalledTimes(1);
  });

  it('asks for the master password at start while the vault is locked', async () => {
    const { sync, fetchTransactions } = await setup('locked');
    await sync.start();
    expect(fetchTransactions).not.toHaveBeenCalled();
    expect(sync.needsSignIn()).toBe(true);
    expect(sync.needsUnlock()).toBe(true);
    await sync.signedIn();
    expect(sync.needsSignIn()).toBe(false);
    expect(sync.needsUnlock()).toBe(false);
  });

  it('asks for a TAN, not the password, once the vault is unlocked into an ended session', async () => {
    const { sync } = await setup('locked');
    await sync.start();
    sync.unlocked();
    expect(sync.needsUnlock()).toBe(false);
    expect(sync.needsSignIn()).toBe(true);
  });

  it('keeps the timer after a failed fetch and shows the error', async () => {
    const { sync, fetchTransactions } = await setup();
    await sync.start();
    fetchTransactions.mockResolvedValueOnce({ ok: false, code: 'SYNC_FAILED', message: 'no' });
    await vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS);
    expect(sync.error()).toEqual({ code: 'SYNC_FAILED', message: 'no' });
    expect(sync.needsSignIn()).toBe(false);
    await vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS);
    expect(sync.error()).toBeNull();
  });

  it('reports a missing answer from the main process', async () => {
    const { sync, fetchTransactions } = await setup();
    fetchTransactions.mockRejectedValueOnce(new Error('ipc'));
    await sync.sync();
    expect(sync.error()?.code).toBe('NO_ANSWER');
    expect(sync.syncing()).toBe(false);
  });

  it('runs one follow-up when a sync is asked for during a running sync', async () => {
    const { sync, store, fetchTransactions } = await setup();
    store.setComdirectWindowDays(90);
    const first = sync.sync();
    store.setComdirectWindowDays(365);
    await Promise.all([sync.sync(), sync.sync(), first]);
    expect(fetchTransactions.mock.calls.map((c) => c[0])).toEqual([90, 365]);
  });

  it('drops the queued follow-up when the session is gone', async () => {
    const { sync, fetchTransactions } = await setup();
    fetchTransactions.mockResolvedValueOnce({ ok: false, code: 'SIGNED_OUT', message: '' });
    await Promise.all([sync.sync(), sync.sync()]);
    expect(fetchTransactions).toHaveBeenCalledTimes(1);
    expect(sync.needsSignIn()).toBe(true);
  });

  it('holds a purchase that matches an own entry until the user resolves it', async () => {
    const { sync, store } = await setup();
    store.setComdirectWindowDays(90);
    store.addTransaction({
      amountCents: 500,
      categoryId: store.categories()[0].id,
      date: '2026-11-29',
      note: 'mine',
    });
    await sync.sync();
    expect(store.transactions()).toHaveLength(1);
    expect(sync.conflicts()).toHaveLength(1);
    expect(sync.resolve(sync.conflicts()[0], 'keep-entry')).toBe(true);
    expect(sync.conflicts()).toEqual([]);
    expect(store.transactions()[0].externalId).toBe('r1');
  });

  it('drops a held purchase from the list when its entry is gone', async () => {
    const { sync, store } = await setup();
    store.setComdirectWindowDays(90);
    store.addTransaction({
      amountCents: 500,
      categoryId: store.categories()[0].id,
      date: '2026-11-29',
      note: 'mine',
    });
    await sync.sync();
    store.deleteTransactions([store.transactions()[0].id]);
    expect(sync.resolve(sync.conflicts()[0], 'keep-both')).toBe(false);
    expect(sync.conflicts()).toEqual([]);
  });
});

import { TestBed } from '@angular/core/testing';
import { STORAGE, StorageBridge } from '../data/storage';
import { StoreData } from '../data/model';
import { emptyData, Store } from '../data/store';
import { signal } from '@angular/core';
import { SyncService } from '../sync/sync-service';
import { ReflectionFlow } from './reflection-flow';

const expense = (date: string) => ({
  id: 'e' + date,
  amountCents: 500,
  categoryId: 'food',
  date,
  note: '',
  source: 'manual' as const,
});

async function setup(stored: StoreData, startupDone = signal(true)) {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: bridge },
      { provide: SyncService, useValue: { startupDone } },
    ],
  });
  const store = TestBed.inject(Store);
  await store.init();
  return { store, flow: TestBed.inject(ReflectionFlow) };
}

describe('ReflectionFlow', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('looks back at the month before today', async () => {
    const { flow } = await setup(emptyData());
    expect(flow.month).toBe('2026-11');
  });

  it('opens by itself when the month just ended has data and no reflection', async () => {
    const { flow } = await setup({ ...emptyData(), transactions: [expense('2026-11-30')] });
    expect(flow.visible()).toBe(true);
  });

  it('stays closed for a month without any data', async () => {
    const { flow } = await setup({ ...emptyData(), transactions: [expense('2026-12-01')] });
    expect(flow.visible()).toBe(false);
  });

  it('stays closed once the month has a reflection, done or skipped', async () => {
    const { flow, store } = await setup({ ...emptyData(), transactions: [expense('2026-11-30')] });
    store.skipReflection('2026-11');
    expect(flow.visible()).toBe(false);
  });

  it('hides on Later without storing anything, and asks again at the next start', async () => {
    const stored = { ...emptyData(), transactions: [expense('2026-11-30')] };
    const { flow, store } = await setup(stored);
    flow.later();
    expect(flow.visible()).toBe(false);
    expect(store.reflections()).toEqual([]);

    TestBed.resetTestingModule();
    const next = await setup(stored);
    expect(next.flow.visible()).toBe(true);
  });

  it('stores the answers as done on finish', async () => {
    const { flow, store } = await setup({ ...emptyData(), transactions: [expense('2026-11-30')] });
    flow.finish({ nextGoal: 'Cook more' });
    expect(store.reflections()).toEqual([
      { id: '2026-11', status: 'done', nextGoal: 'Cook more', updatedAt: '2026-12-02' },
    ]);
    // The finish screen keeps the dialog open until it is closed.
    expect(flow.visible()).toBe(true);
    flow.close();
    expect(flow.visible()).toBe(false);
  });

  it('pays gold on finish, once per month, and never on skip', async () => {
    const { flow, store } = await setup({ ...emptyData(), transactions: [expense('2026-11-30')] });
    flow.finish({});
    expect(flow.reward()).toBe(50);
    expect(store.game().goldEarned).toBe(50);
    flow.finish({});
    expect(flow.reward()).toBe(0);
    expect(store.game().goldEarned).toBe(50);
  });

  it('pays nothing for a skipped month', async () => {
    const { flow, store } = await setup({ ...emptyData(), transactions: [expense('2026-11-30')] });
    flow.skip();
    expect(flow.reward()).toBeNull();
    expect(store.game().goldEarned).toBe(0);
  });

  it('stores a skipped month on skip', async () => {
    const { flow, store } = await setup({ ...emptyData(), transactions: [expense('2026-11-30')] });
    flow.skip();
    expect(store.reflections()[0]).toMatchObject({ id: '2026-11', status: 'skipped' });
    expect(flow.visible()).toBe(false);
  });

  it('opens manually even for an empty month or one that is done', async () => {
    const { flow, store } = await setup(emptyData());
    flow.open();
    expect(flow.visible()).toBe(true);
    flow.finish({});
    flow.close();
    expect(flow.visible()).toBe(false);
    flow.open();
    expect(flow.visible()).toBe(true);
    expect(flow.existing()?.status).toBe('done');
    expect(store.reflections().length).toBe(1);
  });

  it('keeps finished answers when Skip is called on a done month', async () => {
    const { flow, store } = await setup({ ...emptyData(), transactions: [expense('2026-11-30')] });
    flow.finish({ nextGoal: 'Cook more' });
    flow.open();
    flow.skip();
    expect(store.reflections()[0]).toMatchObject({ status: 'done', nextGoal: 'Cook more' });
  });

  it('waits for the startup sync before opening by itself', async () => {
    const startupDone = signal(false);
    const { flow } = await setup(
      { ...emptyData(), transactions: [expense('2026-11-30')] },
      startupDone,
    );
    expect(flow.visible()).toBe(false);
    startupDone.set(true);
    expect(flow.visible()).toBe(true);
  });

  it('exposes the goal of a done reflection and the current month', async () => {
    const { flow } = await setup(emptyData());
    expect(flow.currentMonth).toBe('2026-12');
    expect(flow.nextGoal()).toBeNull();
    flow.finish({ nextGoal: 'Cook more' });
    expect(flow.nextGoal()).toBe('Cook more');
  });

  it('lists finished reflections newest first and leaves out skipped ones', async () => {
    const { flow } = await setup({
      ...emptyData(),
      reflections: [
        { id: '2026-09', status: 'done', updatedAt: '2026-10-01' },
        { id: '2026-10', status: 'skipped', updatedAt: '2026-11-01' },
        { id: '2026-11', status: 'done', updatedAt: '2026-12-01' },
      ],
    });
    expect(flow.history().map((r) => r.id)).toEqual(['2026-11', '2026-09']);
  });

  it('opens and closes the history', async () => {
    const { flow } = await setup(emptyData());
    flow.openHistory();
    expect(flow.historyOpen()).toBe(true);
    flow.closeHistory();
    expect(flow.historyOpen()).toBe(false);
  });
});

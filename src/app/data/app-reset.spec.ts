import { TestBed } from '@angular/core/testing';
import { StoreData } from './model';
import { Router } from '@angular/router';
import { AppReset } from './app-reset';
import { ComdirectSync } from '../comdirect/comdirect-sync';
import { SyncService } from '../sync/sync-service';
import { STORAGE, StorageBridge } from './storage';
import { emptyData, Store } from './store';

function setup(reset: StorageBridge['reset'], syncService?: Partial<SyncService>) {
  const saved: StoreData[] = [];
  const navigate = vi.fn().mockResolvedValue(true);
  const syncReset = vi.fn();
  const bridge: StorageBridge = {
    load: () => Promise.resolve(emptyData()),
    save: (data) => {
      saved.push(data);
      return Promise.resolve();
    },
    reset,
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: bridge },
      { provide: Router, useValue: { navigateByUrl: navigate } },
      { provide: ComdirectSync, useValue: { reset: syncReset } },
      ...(syncService ? [{ provide: SyncService, useValue: syncService }] : []),
    ],
  });
  return {
    appReset: TestBed.inject(AppReset),
    store: TestBed.inject(Store),
    saved,
    navigate,
    syncReset,
  };
}

describe('AppReset', () => {
  it('deletes the stored data, then empties the running app, without saving old data', async () => {
    const order: string[] = [];
    let store!: Store;
    const { appReset, ...rest } = setup(async () => {
      order.push('reset');
      // A change that arrives while the data is deleted must not be written back.
      store.update((d) => ({ ...d, settings: { ...d.settings, monthlyBudgetCents: 7 } }));
      TestBed.tick();
    });
    store = rest.store;
    await store.init();
    TestBed.tick();
    rest.saved.length = 0;
    rest.syncReset.mockImplementation(() => order.push('sync'));
    rest.navigate.mockImplementation(async () => order.push('navigate'));
    await appReset.run();
    expect(order).toEqual(['reset', 'sync', 'navigate']);
    expect(store.settings().monthlyBudgetCents).toBe(0);
    TestBed.tick();
    expect(rest.saved).toEqual([emptyData()]);
  });

  it('works in a browser bridge without reset support', async () => {
    const { appReset, navigate } = setup(undefined);
    await appReset.run();
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('resumes saving, keeps the data and rethrows when the reset fails', async () => {
    const { appReset, store, saved, syncReset, navigate } = setup(() =>
      Promise.reject(new Error('disk')),
    );
    await store.init();
    TestBed.tick();
    store.update((d) => ({ ...d, settings: { ...d.settings, monthlyBudgetCents: 5 } }));
    await expect(appReset.run()).rejects.toThrow('disk');
    TestBed.tick();
    expect(syncReset).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(store.settings().monthlyBudgetCents).toBe(5);
    expect(saved.at(-1)?.settings.monthlyBudgetCents).toBe(5);
  });

  it('keeps the monthly budget and the category limits when asked to', async () => {
    const { appReset, store } = setup(async () => {});
    await store.init();
    const category = { id: 'c', name: 'Food', icon: 'x', color: '#fff', monthlyLimitCents: 5000 };
    store.update((d) => ({
      ...d,
      categories: [category],
      transactions: [
        {
          id: 't',
          amountCents: 1,
          categoryId: 'c',
          date: '2026-12-01',
          note: '',
          source: 'manual',
        },
      ],
      settings: { ...d.settings, monthlyBudgetCents: 9000, theme: 'dark' },
    }));
    await appReset.run({ keepBudgets: true });
    expect(store.data().categories).toEqual([category]);
    expect(store.settings().monthlyBudgetCents).toBe(9000);
    expect(store.settings().theme).toBeUndefined();
    expect(store.data().transactions).toEqual([]);
  });

  it('deletes the budgets too when not asked to keep them', async () => {
    const { appReset, store } = setup(async () => {});
    await store.init();
    store.update((d) => ({ ...d, settings: { ...d.settings, monthlyBudgetCents: 9000 } }));
    await appReset.run({ keepBudgets: false });
    expect(store.data()).toEqual(emptyData());
  });

  describe('with Drive sync on', () => {
    const connected = (over: Partial<Record<string, unknown>> = {}) => {
      const calls: string[] = [];
      const service = {
        active: true,
        syncing: () => false,
        problem: () => null,
        syncNow: async () => void calls.push('sync'),
        clearLocalState: () => void calls.push('clear'),
        ...over,
      } as unknown as Partial<SyncService>;
      return { calls, service };
    };

    it('uploads the reset data before deleting anything', async () => {
      const { calls, service } = connected();
      const { appReset, store } = setup(async () => void calls.push('wipe'), service);
      await store.init();
      let uploaded: StoreData | null = null;
      (service as { syncNow: () => Promise<void> }).syncNow = async () => {
        uploaded = store.data();
        calls.push('sync');
      };
      store.update((d) => ({
        ...d,
        settings: { ...d.settings, monthlyBudgetCents: 9000 },
      }));
      await appReset.run({ keepBudgets: true });
      expect(calls).toEqual(['sync', 'wipe', 'clear']);
      expect(uploaded).toMatchObject({ transactions: [], settings: { monthlyBudgetCents: 9000 } });
    });

    it('keeps everything and rethrows when the upload fails', async () => {
      const wipe = vi.fn();
      const { service } = connected({ problem: () => 'failed' });
      const { appReset, store, navigate } = setup(async () => wipe(), service);
      await store.init();
      store.update((d) => ({ ...d, settings: { ...d.settings, monthlyBudgetCents: 5 } }));
      await expect(appReset.run()).rejects.toThrow('could not be uploaded');
      expect(wipe).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
      expect(store.settings().monthlyBudgetCents).toBe(5);
    });

    it('refuses while a sync is running', async () => {
      const wipe = vi.fn();
      const { service } = connected({ syncing: () => true });
      const { appReset, store } = setup(async () => wipe(), service);
      await store.init();
      await expect(appReset.run()).rejects.toThrow('sync is running');
      expect(wipe).not.toHaveBeenCalled();
    });
  });

  it('forgets the sync ledger', async () => {
    localStorage.setItem('kakeibo.sync.ledger', '{"a:1":{}}');
    const { appReset } = setup(async () => {});
    await appReset.run();
    expect(localStorage.getItem('kakeibo.sync.ledger')).toBeNull();
  });
});

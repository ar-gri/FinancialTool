import { TestBed } from '@angular/core/testing';
import { StoreData } from './model';
import { Router } from '@angular/router';
import { AppReset } from './app-reset';
import { ComdirectSync } from '../comdirect/comdirect-sync';
import { STORAGE, StorageBridge } from './storage';
import { emptyData, Store } from './store';

function setup(reset: StorageBridge['reset']) {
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

  it('forgets the sync ledger', async () => {
    localStorage.setItem('kakeibo.sync.ledger', '{"a:1":{}}');
    const { appReset } = setup(async () => {});
    await appReset.run();
    expect(localStorage.getItem('kakeibo.sync.ledger')).toBeNull();
  });
});

import { TestBed } from '@angular/core/testing';
import { StoreData } from './model';
import { AppReset, RELOAD_APP } from './app-reset';
import { STORAGE, StorageBridge } from './storage';
import { emptyData, Store } from './store';

function setup(reset: StorageBridge['reset']) {
  const saved: StoreData[] = [];
  const reload = vi.fn();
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
      { provide: RELOAD_APP, useValue: reload },
    ],
  });
  return { appReset: TestBed.inject(AppReset), store: TestBed.inject(Store), saved, reload };
}

describe('AppReset', () => {
  it('deletes the stored data, then reloads, without saving anything meanwhile', async () => {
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
    rest.reload.mockImplementation(() => order.push('reload'));
    await appReset.run();
    expect(order).toEqual(['reset', 'reload']);
    expect(rest.saved).toEqual([]);
  });

  it('reloads in a browser bridge without reset support', async () => {
    const { appReset, reload } = setup(undefined);
    await appReset.run();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('resumes saving, keeps the window and rethrows when the reset fails', async () => {
    const { appReset, store, saved, reload } = setup(() => Promise.reject(new Error('disk')));
    await store.init();
    TestBed.tick();
    await expect(appReset.run()).rejects.toThrow('disk');
    TestBed.tick();
    expect(reload).not.toHaveBeenCalled();
    expect(saved.length).toBe(1);
  });
});

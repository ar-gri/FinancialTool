import { TestBed } from '@angular/core/testing';
import { StoreData } from './model';
import { defaultCategories, SEED_ENABLED, seedData } from './seed';
import { createLocalStorageBridge, STORAGE, StorageBridge } from './storage';
import { emptyData, Store } from './store';

function setup(stored: StoreData | null, seedEnabled = false) {
  const saved: StoreData[] = [];
  const bridge: StorageBridge = {
    seed: false,
    load: () => Promise.resolve(stored),
    save: (data) => {
      saved.push(data);
      return Promise.resolve();
    },
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: bridge },
      { provide: SEED_ENABLED, useValue: seedEnabled },
    ],
  });
  return { store: TestBed.inject(Store), saved };
}

describe('Store', () => {
  it('starts with the default categories and persists them when nothing is stored', async () => {
    const { store, saved } = setup(null);
    await store.init();
    TestBed.tick();
    expect(store.data()).toEqual({ ...emptyData(), categories: defaultCategories() });
    expect(store.categories().length).toBe(7);
    expect(store.transactions()).toEqual([]);
    expect(saved.length).toBe(1);
  });

  it('exposes stored data as signals without writing it back', async () => {
    const stored = { ...emptyData(), settings: { monthlyBudgetCents: 240000 } };
    const { store, saved } = setup(stored);
    await store.init();
    TestBed.tick();
    expect(store.settings().monthlyBudgetCents).toBe(240000);
    expect(saved).toEqual([]);
  });

  it('persists once after a burst of updates', async () => {
    const { store, saved } = setup(null);
    await store.init();
    for (const cents of [100, 200, 300]) {
      store.update((d) => ({ ...d, settings: { monthlyBudgetCents: cents } }));
    }
    TestBed.tick();
    expect(saved.length).toBe(1);
    expect(saved[0].settings.monthlyBudgetCents).toBe(300);
  });

  it('does not save changes made before init finished', async () => {
    const { store, saved } = setup(null);
    store.update((d) => ({ ...d, settings: { monthlyBudgetCents: 5 } }));
    TestBed.tick();
    expect(saved).toEqual([]);
  });
});

describe('Store load failure', () => {
  it('starts empty and does not save over the unreadable file', async () => {
    const saved: StoreData[] = [];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: STORAGE,
          useValue: {
            seed: false,
            load: () => Promise.reject(new Error('EACCES')),
            save: (d: StoreData) => (saved.push(d), Promise.resolve()),
          } satisfies StorageBridge,
        },
        { provide: SEED_ENABLED, useValue: false },
      ],
    });
    const store = TestBed.inject(Store);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await store.init();
    store.update((d) => ({ ...d, settings: { monthlyBudgetCents: 1 } }));
    TestBed.tick();
    expect(saved).toEqual([]);
  });
});

describe('Store seeding', () => {
  it('seeds an empty store and persists the seed when enabled', async () => {
    const { store, saved } = setup(null, true);
    await store.init();
    TestBed.tick();
    expect(store.data()).toEqual(seedData());
    expect(saved.length).toBe(1);
  });

  it('never replaces stored data with the seed', async () => {
    const stored = emptyData();
    const { store, saved } = setup(stored, true);
    await store.init();
    TestBed.tick();
    expect(store.data()).toEqual(stored);
    expect(saved).toEqual([]);
  });
});

describe('localStorage bridge', () => {
  function memoryStorage(initial?: string): Storage {
    const map = new Map<string, string>(initial === undefined ? [] : [['kakeibo', initial]]);
    return {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
    } as Storage;
  }

  it('round-trips data', async () => {
    const bridge = createLocalStorageBridge(memoryStorage());
    expect(await bridge.load()).toBeNull();
    await bridge.save(emptyData());
    expect(await bridge.load()).toEqual(emptyData());
  });

  it('ignores corrupt content and unknown versions', async () => {
    expect(await createLocalStorageBridge(memoryStorage('{oops')).load()).toBeNull();
    expect(await createLocalStorageBridge(memoryStorage('{"version":2}')).load()).toBeNull();
  });
});

import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { appConfig } from './app.config';
import { StoreData } from './data/model';
import { SEED_ENABLED } from './data/seed';
import { seedData } from './data/test-data';
import { STORAGE, StorageBridge } from './data/storage';
import { Store } from './data/store';

describe('app start', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T08:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  async function start(disk: { data: StoreData }) {
    const bridge: StorageBridge = {
      seed: false,
      load: () => Promise.resolve(disk.data),
      save: (data) => {
        disk.data = data;
        return Promise.resolve();
      },
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        { provide: STORAGE, useValue: bridge },
        { provide: SEED_ENABLED, useValue: false },
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const store = TestBed.inject(Store);
    TestBed.tick();
    await Promise.resolve();
    return store;
  }

  it('books due items once, even when the app starts twice on the same day', async () => {
    const disk = { data: seedData() };
    const rent = (store: Store) =>
      store.transactions().filter((t) => t.id.startsWith('recurring:rec-rent:'));

    expect(rent(await start(disk)).map((t) => t.date)).toEqual(['2026-12-01']);
    expect(rent(await start(disk)).map((t) => t.date)).toEqual(['2026-12-01']);
    expect(disk.data.recurring.find((r) => r.id === 'rec-rent')!.nextDue).toBe('2027-01-01');
  });
});

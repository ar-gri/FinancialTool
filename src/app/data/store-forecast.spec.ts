import { TestBed } from '@angular/core/testing';
import { StoreData } from './model';
import { STORAGE, StorageBridge } from './storage';
import { emptyData, Store } from './store';

async function setup(stored: StoreData = emptyData()) {
  const saved: StoreData[] = [];
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: (data) => {
      saved.push(data);
      return Promise.resolve();
    },
  };
  TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: bridge }] });
  const store = TestBed.inject(Store);
  await store.init();
  return { store, saved };
}

describe('Store forecasts', () => {
  it('has no forecasts in files saved before the chart', async () => {
    const { store } = await setup();
    expect(store.forecasts()).toEqual({});
  });

  it('keeps the curve of each month and reads it back', async () => {
    const { store } = await setup();
    store.saveForecast('2026-11', [10, 20, 30]);
    store.saveForecast('2026-12', [5, 5, 5]);
    expect(store.forecasts()).toEqual({ '2026-11': [10, 20, 30], '2026-12': [5, 5, 5] });
  });

  it('does not change the data when the same curve is saved again', async () => {
    const { store } = await setup();
    store.saveForecast('2026-11', [10, 20, 30]);
    const before = store.data();
    store.saveForecast('2026-11', [10, 20, 30]);
    expect(store.data()).toBe(before);
  });

  it('replaces the stored curve when it changed', async () => {
    const { store } = await setup();
    store.saveForecast('2026-11', [10, 20, 30]);
    store.saveForecast('2026-11', [10, 25, 40]);
    expect(store.forecasts()['2026-11']).toEqual([10, 25, 40]);
  });

  it('loads stored forecasts and drops them with a reset', async () => {
    const { store } = await setup({ ...emptyData(), forecasts: { '2026-10': [1, 2] } });
    expect(store.forecasts()['2026-10']).toEqual([1, 2]);
    store.reset();
    expect(store.forecasts()).toEqual({});
  });
});

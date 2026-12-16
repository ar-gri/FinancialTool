import { TestBed } from '@angular/core/testing';
import { StoreData } from './model';
import { defaultCategories } from './seed';
import { STORAGE } from './storage';
import { emptyData, Store } from './store';
import { XP_PER_EXPENSE } from '../game/xp';

async function setup() {
  const stored: StoreData = {
    ...emptyData(),
    categories: defaultCategories(),
    transactions: [
      {
        id: 'bank',
        amountCents: 1000,
        categoryId: defaultCategories()[0].id,
        date: '2026-11-12',
        note: 'Shop',
        source: 'import',
      },
    ],
  };
  TestBed.configureTestingModule({
    providers: [
      {
        provide: STORAGE,
        useValue: { load: () => Promise.resolve(stored), save: () => Promise.resolve() },
      },
    ],
  });
  const store = TestBed.inject(Store);
  await store.init();
  const [a, b] = store.categories().map((c) => c.id);
  return { store, a, b };
}

describe('Store game rewards', () => {
  it('pays XP for a manual expense and none for a synced one', async () => {
    const { store, a } = await setup();
    expect(store.game().xp).toBe(0);
    store.addTransaction({ amountCents: 500, categoryId: a, date: '2026-11-13', note: '' });
    expect(store.game().xp).toBe(XP_PER_EXPENSE);
    store.importBankTransactions([
      { reference: 'r1', bookingDate: '2026-11-14', amountCents: -900, payee: 'Shop' },
    ]);
    expect(store.game().xp).toBe(XP_PER_EXPENSE);
  });

  it('marks items the user categorized, and takes the mark back with the undo', async () => {
    const { store, b } = await setup();
    expect(store.transactions()[0].categorizedByUser).toBeUndefined();
    const change = store.recategorizeReversibly(['bank'], b)!;
    expect(store.transactions()[0].categorizedByUser).toBe(true);
    change.undo();
    expect(store.transactions()[0].categorizedByUser).toBeUndefined();
  });

  it('marks an item the user splits', async () => {
    const { store, a, b } = await setup();
    store.splitTransaction('bank', [
      { categoryId: a, amountCents: 400 },
      { categoryId: b, amountCents: 600 },
    ]);
    expect(store.transactions()[0].categorizedByUser).toBe(true);
  });
});

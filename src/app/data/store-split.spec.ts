import { TestBed } from '@angular/core/testing';
import { StoreData } from './model';
import { defaultCategories } from './seed';
import { STORAGE } from './storage';
import { partsOf } from './split';
import { emptyData, Store } from './store';

async function setup() {
  const categories = defaultCategories();
  const stored: StoreData = { ...emptyData(), categories };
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
  const [a, b, c] = store.categories().map((x) => x.id);
  const id = store.addTransaction({
    amountCents: 10000,
    categoryId: a,
    date: '2026-11-12',
    note: 'Supermarket',
  })!;
  return { store, a, b, c, id };
}

describe('Store.splitTransaction', () => {
  it('stores parts that add up and files the expense under the largest part', async () => {
    const { store, a, b, id } = await setup();
    expect(
      store.splitTransaction(id, [
        { categoryId: a, amountCents: 3000 },
        { categoryId: b, amountCents: 7000 },
      ]),
    ).toBe(true);
    const t = store.transactions().find((x) => x.id === id)!;
    expect(t.amountCents).toBe(10000);
    expect(t.categoryId).toBe(b);
    expect(t.splits).toEqual([
      { categoryId: a, amountCents: 3000 },
      { categoryId: b, amountCents: 7000 },
    ]);
  });

  it('rejects parts that do not add up to the amount', async () => {
    const { store, a, b, id } = await setup();
    const before = store.transactions();
    expect(
      store.splitTransaction(id, [
        { categoryId: a, amountCents: 3000 },
        { categoryId: b, amountCents: 6999 },
      ]),
    ).toBe(false);
    expect(store.transactions()).toBe(before);
  });

  it('rejects an unknown category, a single part and an unknown transaction', async () => {
    const { store, a, id } = await setup();
    const two = [
      { categoryId: a, amountCents: 5000 },
      { categoryId: 'nope', amountCents: 5000 },
    ];
    expect(store.splitTransaction(id, two)).toBe(false);
    expect(store.splitTransaction(id, [{ categoryId: a, amountCents: 10000 }])).toBe(false);
    expect(store.splitTransaction('missing', two)).toBe(false);
  });

  it('takes a split back with null', async () => {
    const { store, a, b, id } = await setup();
    store.splitTransaction(id, [
      { categoryId: a, amountCents: 3000 },
      { categoryId: b, amountCents: 7000 },
    ]);
    expect(store.splitTransaction(id, null)).toBe(true);
    expect(store.transactions().find((x) => x.id === id)!.splits).toBeUndefined();
    expect(store.splitTransaction(id, null)).toBe(false);
  });

  it('leaves a split alone when its category is bulk-changed', async () => {
    const { store, a, b, c, id } = await setup();
    store.splitTransaction(id, [
      { categoryId: a, amountCents: 3000 },
      { categoryId: b, amountCents: 7000 },
    ]);
    expect(store.setTransactionsCategory([id], c)).toBe(0);
    expect(store.transactions().find((x) => x.id === id)!.splits).toHaveLength(2);
  });

  it('moves the parts of a deleted category and merges parts that meet', async () => {
    const { store, a, b, c, id } = await setup();
    store.splitTransaction(id, [
      { categoryId: a, amountCents: 3000 },
      { categoryId: b, amountCents: 5000 },
      { categoryId: c, amountCents: 2000 },
    ]);
    expect(store.deleteCategory(a, b)).toBe(true);
    const t = store.transactions().find((x) => x.id === id)!;
    expect(t.splits).toEqual([
      { categoryId: b, amountCents: 8000 },
      { categoryId: c, amountCents: 2000 },
    ]);
    expect(t.categoryId).toBe(b);
  });

  it('drops the split when deleting a category leaves one part', async () => {
    const { store, a, b, id } = await setup();
    store.splitTransaction(id, [
      { categoryId: a, amountCents: 3000 },
      { categoryId: b, amountCents: 7000 },
    ]);
    expect(store.deleteCategory(a, b)).toBe(true);
    const t = store.transactions().find((x) => x.id === id)!;
    expect(t.splits).toBeUndefined();
    expect(t.categoryId).toBe(b);
  });

  it('refuses to delete a category that only a part uses, unless moved', async () => {
    const { store, a, b, id } = await setup();
    store.splitTransaction(id, [
      { categoryId: a, amountCents: 3000 },
      { categoryId: b, amountCents: 7000 },
    ]);
    expect(store.deleteCategory(a)).toBe(false);
  });

  it('keeps a split when a CSV import adds rows', async () => {
    const { store, a, b, id } = await setup();
    store.splitTransaction(id, [
      { categoryId: a, amountCents: 3000 },
      { categoryId: b, amountCents: 7000 },
    ]);
    expect(
      store.importTransactions([
        { amountCents: 500, categoryId: a, date: '2026-11-13', payee: 'Bakery' },
      ]),
    ).toBe(1);
    expect(store.transactions().find((x) => x.id === id)!.splits).toHaveLength(2);
    expect(store.transactions()).toHaveLength(2);
  });

  it('lets the user recategorize a transaction whose split went stale', async () => {
    const { store, a, b, c, id } = await setup();
    store.update((d) => ({
      ...d,
      transactions: d.transactions.map((t) =>
        t.id === id
          ? {
              ...t,
              amountCents: 12000,
              splits: [
                { categoryId: a, amountCents: 3000 },
                { categoryId: b, amountCents: 7000 },
              ],
            }
          : t,
      ),
    }));
    expect(store.setTransactionsCategory([id], c)).toBe(1);
  });

  it('survives a malformed splits value from an imported file', async () => {
    const { store, id } = await setup();
    store.update((d) => ({
      ...d,
      transactions: d.transactions.map((t) =>
        t.id === id ? { ...t, splits: 'oops' as never } : t,
      ),
    }));
    expect(partsOf(store.transactions()[0])).toHaveLength(1);
  });
});

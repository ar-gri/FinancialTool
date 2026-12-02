import { TestBed } from '@angular/core/testing';
import { StoreData } from './model';
import { defaultCategories } from './seed';
import { STORAGE, StorageBridge } from './storage';
import { emptyData, Store } from './store';

async function setup(stored: StoreData = { ...emptyData(), categories: defaultCategories() }) {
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

describe('Store keywords', () => {
  it('loads files saved before keywords with the defaults', async () => {
    const { store } = await setup();
    expect(store.categoryKeywords()['groceries']).toContain('rewe');
    expect(store.data().categoryKeywords).toBeUndefined();
    expect(store.orphanKeywords()).toEqual([]);
  });

  it('adds, edits and removes keywords, normalized, and stores them', async () => {
    const { store } = await setup();
    expect(store.addKeyword('groceries', '  Bio  Hof ')).toBe(true);
    expect(store.categoryKeywords()['groceries']).toContain('bio hof');
    expect(store.updateKeyword('groceries', 'bio hof', 'Hofladen')).toBe(true);
    expect(store.categoryKeywords()['groceries']).toContain('hofladen');
    expect(store.categoryKeywords()['groceries']).not.toContain('bio hof');
    expect(store.removeKeyword('groceries', 'rewe')).toBe(true);
    expect(store.categoryKeywords()['groceries']).not.toContain('rewe');
    expect(store.categoryKeywords()['dining']).toContain('lieferando');
    expect(store.data().categoryKeywords).toBeDefined();
  });

  it('rejects blank, duplicate and unknown input without changing anything', async () => {
    const { store } = await setup();
    expect(store.addKeyword('groceries', '   ')).toBe(false);
    expect(store.addKeyword('groceries', 'LIDL')).toBe(false);
    expect(store.addKeyword('dining', 'lidl')).toBe(false);
    expect(store.addKeyword('nope', 'abc')).toBe(false);
    expect(store.updateKeyword('groceries', 'lidl', 'netflix')).toBe(false);
    expect(store.updateKeyword('groceries', 'missing', 'abc')).toBe(false);
    expect(store.removeKeyword('groceries', 'missing')).toBe(false);
    expect(store.data().categoryKeywords).toBeUndefined();
  });

  it('keeps the keywords of a deleted category as orphans', async () => {
    const { store } = await setup();
    const words = store.categoryKeywords()['health'];
    expect(store.deleteCategory('health')).toBe(true);
    expect(store.orphanKeywords()).toEqual(words);
    expect(store.addKeyword('groceries', words[0])).toBe(false);
  });

  it('removes all orphans', async () => {
    const { store } = await setup();
    store.deleteCategory('health');
    expect(store.removeOrphanKeywords()).toBeGreaterThan(0);
    expect(store.orphanKeywords()).toEqual([]);
    expect(store.removeOrphanKeywords()).toBe(0);
    expect(Object.keys(store.categoryKeywords())).not.toContain('health');
  });

  it('moves all orphans to one category', async () => {
    const { store } = await setup();
    const health = store.categoryKeywords()['health'];
    const leisure = store.categoryKeywords()['leisure'];
    store.deleteCategory('health');
    expect(store.moveOrphanKeywords('nope')).toBe(0);
    expect(store.orphanKeywords()).toEqual(health);
    expect(store.moveOrphanKeywords('leisure')).toBe(health.length);
    expect(store.orphanKeywords()).toEqual([]);
    expect(store.categoryKeywords()['leisure']).toEqual([...leisure, ...health]);
  });

  it('assigns orphans one by one, or drops them', async () => {
    const { store } = await setup();
    store.deleteCategory('health');
    expect(store.assignOrphanKeyword('apotheke', 'groceries')).toBe(true);
    expect(store.assignOrphanKeyword('arzt', null)).toBe(true);
    expect(store.assignOrphanKeyword('rewe', 'dining')).toBe(false);
    expect(store.assignOrphanKeyword('praxis', 'nope')).toBe(false);
    expect(store.categoryKeywords()['groceries']).toContain('apotheke');
    expect(store.orphanKeywords()).not.toContain('apotheke');
    expect(store.orphanKeywords()).not.toContain('arzt');
    expect(store.orphanKeywords()).toContain('praxis');
  });

  it('gives a category added later its default keywords once keywords are stored', async () => {
    const { store } = await setup({
      ...emptyData(),
      categories: defaultCategories().filter((c) => c.id !== 'health'),
    });
    store.addKeyword('groceries', 'hofladen');
    const id = store.addCategory({ name: 'Gesundheit', icon: '薬', color: '#fff' })!;
    expect(store.categoryKeywords()[id]).toContain('apotheke');
  });

  it('keeps the default keywords of a category that is renamed before any keyword change', async () => {
    const { store } = await setup();
    store.updateCategory('groceries', { name: 'Supermarkt', icon: '菜', color: '#fff' });
    store.updateCategory('leisure', { name: 'Groceries', icon: '遊', color: '#fff' });
    expect(store.categoryKeywords()['groceries']).toContain('rewe');
    expect(store.categoryKeywords()['leisure']).toContain('kino');
  });

  it('saves the keywords with the user data', async () => {
    const { store, saved } = await setup();
    store.addKeyword('groceries', 'hofladen');
    TestBed.tick();
    expect(saved.at(-1)?.categoryKeywords?.['groceries']).toContain('hofladen');
  });
});

describe('Store.importBankTransactions with keywords', () => {
  const buy = (reference: string, payee: string) => ({
    reference,
    bookingDate: '2026-11-30',
    amountCents: -1250,
    payee,
  });

  it('categorizes a synced purchase by keyword, also behind a field marker', async () => {
    const { store } = await setup();
    store.importBankTransactions([buy('r1', '01aldi nord, damme  de 02karte nr. 4871')]);
    expect(store.transactions().at(-1)?.categoryId).toBe('groceries');
  });

  it('lets a rule win over a keyword, and also matches the purpose', async () => {
    const { store } = await setup();
    store.addRule({ field: 'payee', text: 'rewe', categoryId: 'leisure' });
    store.addRule({ field: 'purpose', text: 'urlaub', categoryId: 'leisure' });
    store.importBankTransactions([
      buy('r1', 'REWE Markt'),
      { ...buy('r2', 'ALDI Nord'), purpose: 'Urlaub 2026' },
      buy('r3', 'ALDI Nord'),
    ]);
    expect(
      store
        .transactions()
        .slice(-3)
        .map((t) => t.categoryId),
    ).toEqual(['leisure', 'leisure', 'groceries']);
  });

  it('falls back to Other when no keyword matches, and skips keywords of deleted categories', async () => {
    const { store } = await setup();
    store.deleteCategory('groceries');
    store.importBankTransactions([buy('r1', 'REWE'), buy('r2', 'Anna Muster')]);
    expect(store.transactions().map((t) => t.categoryId)).toEqual(['other', 'other']);
  });
});

describe('Store category names', () => {
  it('rejects a name another category has, ignoring case and spaces', async () => {
    const { store } = await setup();
    const before = store.categories().length;
    expect(store.addCategory({ name: '  groceries ', icon: 'x', color: '#fff' })).toBeNull();
    expect(store.categories().length).toBe(before);
    expect(store.updateCategory('dining', { name: 'GROCERIES', icon: 'x', color: '#fff' })).toBe(
      false,
    );
    expect(store.categories().find((c) => c.id === 'dining')?.name).toBe('Dining');
  });

  it('lets a category keep its own name while changing icon or color', async () => {
    const { store } = await setup();
    expect(store.updateCategory('dining', { name: 'dining', icon: 'y', color: '#000' })).toBe(true);
    expect(store.categories().find((c) => c.id === 'dining')).toMatchObject({
      name: 'dining',
      icon: 'y',
    });
  });
});

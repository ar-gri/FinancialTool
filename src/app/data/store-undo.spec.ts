import { TestBed } from '@angular/core/testing';
import { StoreData, Transaction } from './model';
import { STORAGE, StorageBridge } from './storage';
import { emptyData, Store } from './store';

const tx = (id: string, extra: Partial<Transaction> = {}): Transaction => ({
  id,
  note: id,
  amountCents: 100,
  categoryId: 'food',
  date: '2026-11-10',
  source: 'manual',
  ...extra,
});

async function setup(configure: (d: StoreData) => void) {
  const data = emptyData();
  data.categories = [
    { id: 'food', name: 'Food', icon: 'f', color: '#fff', monthlyLimitCents: null },
    { id: 'home', name: 'Home', icon: 'h', color: '#fff', monthlyLimitCents: null },
  ];
  configure(data);
  const bridge: StorageBridge = {
    load: () => Promise.resolve(data),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: bridge }] });
  const store = TestBed.inject(Store);
  await store.init();
  return store;
}

describe('Store undo', () => {
  describe('deleteReversibly', () => {
    it('restores entries at their old positions with receipt and bank reference', async () => {
      const store = await setup((d) => {
        d.transactions = [
          tx('a'),
          tx('b', { receipt: 'receipts/b.jpg', externalId: 'ref-b', source: 'import' }),
          tx('c'),
          tx('d', { receipt: 'receipts/d.jpg' }),
        ];
        d.deposits = [
          { id: 'i1', amountCents: 5, date: '2026-11-11', payee: 'Bank', externalId: 'ref-i' },
        ];
        d.dismissedBankRefs = ['old'];
      });
      const before = store.data();
      const change = store.deleteReversibly(['b', 'd', 'i1'])!;
      expect(change.count).toBe(3);
      expect(store.transactions().map((t) => t.id)).toEqual(['a', 'c']);
      expect(store.data().dismissedBankRefs).toEqual(['old', 'ref-b', 'ref-i']);
      change.undo();
      expect(store.transactions()).toEqual(before.transactions);
      expect(store.deposits()).toEqual(before.deposits);
      expect(store.data().dismissedBankRefs).toEqual(['old']);
    });

    it('returns null when no id matches', async () => {
      const store = await setup((d) => (d.transactions = [tx('a')]));
      expect(store.deleteReversibly(['zzz'])).toBeNull();
    });

    it('does not duplicate an entry that came back by another route', async () => {
      const store = await setup((d) => (d.transactions = [tx('a'), tx('b')]));
      const change = store.deleteReversibly(['a'])!;
      store.update((d) => ({ ...d, transactions: [tx('a'), ...d.transactions] }));
      change.undo();
      expect(store.transactions().map((t) => t.id)).toEqual(['a', 'b']);
    });
  });

  describe('recategorizeReversibly', () => {
    it('restores each entry to its own previous category, deposits included', async () => {
      const store = await setup((d) => {
        d.transactions = [tx('a'), tx('b', { categoryId: 'home' }), tx('c')];
        d.deposits = [
          { id: 'i1', amountCents: 5, date: '2026-11-11', payee: 'Bank' },
          { id: 'i2', amountCents: 5, date: '2026-11-11', payee: 'Bank', categoryId: 'food' },
        ];
      });
      const before = store.data();
      const change = store.recategorizeReversibly(['a', 'b', 'i1', 'i2'], 'home')!;
      expect(change.count).toBe(3);
      change.undo();
      expect(store.transactions()).toEqual(before.transactions);
      expect(store.deposits()).toEqual(before.deposits);
      expect('categoryId' in store.deposits()[0]).toBe(false);
    });

    it('leaves an entry alone that was moved again since', async () => {
      const store = await setup((d) => (d.transactions = [tx('a'), tx('b')]));
      const change = store.recategorizeReversibly(['a', 'b'], 'home')!;
      store.setTransactionsCategory(['a'], 'food');
      store.update((d) => ({
        ...d,
        transactions: d.transactions.map((t) => (t.id === 'b' ? { ...t, categoryId: 'food' } : t)),
      }));
      change.undo();
      expect(store.transactions().map((t) => t.categoryId)).toEqual(['food', 'food']);
    });

    it('returns null for an unknown category or when nothing would change', async () => {
      const store = await setup((d) => (d.transactions = [tx('a')]));
      expect(store.recategorizeReversibly(['a'], 'nope')).toBeNull();
      expect(store.recategorizeReversibly(['a'], 'food')).toBeNull();
    });
  });

  describe('applyRuleReversibly', () => {
    it('moves the matching entries and puts them back', async () => {
      const store = await setup((d) => {
        d.transactions = [tx('a', { note: 'REWE Markt' }), tx('b', { note: 'Bahn' })];
        d.categoryRules = [{ id: 'r1', field: 'any', text: 'rewe', categoryId: 'home' }];
      });
      const before = store.data();
      const change = store.applyRuleReversibly('r1')!;
      expect(change.count).toBe(1);
      expect(store.transactions().map((t) => t.categoryId)).toEqual(['home', 'food']);
      change.undo();
      expect(store.transactions()).toEqual(before.transactions);
    });

    it('returns null for an unknown rule', async () => {
      const store = await setup(() => {});
      expect(store.applyRuleReversibly('nope')).toBeNull();
    });
  });
});

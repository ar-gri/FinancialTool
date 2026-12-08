import { describe, expect, it } from 'vitest';
import { Category, StoreData, Transaction } from './model';
import { emptyGameState } from './store';
import { mergeDuplicateTransactions } from './transaction-dedupe';

const cat = (id: string, name: string): Category => ({
  id,
  name,
  icon: 'more',
  color: '#fff',
  monthlyLimitCents: null,
  variable: true,
});

const tx = (id: string, extra: Partial<Transaction> = {}): Transaction => ({
  id,
  amountCents: 450,
  categoryId: 'food',
  date: '2026-12-01',
  note: 'Bakery',
  source: 'import',
  externalId: 'ref-1',
  ...extra,
});

function data(transactions: Transaction[], deposits: StoreData['deposits'] = []): StoreData {
  return {
    version: 1,
    categories: [cat('food', 'Food'), cat('other', 'Other')],
    transactions,
    deposits,
    recurring: [],
    game: emptyGameState(),
    settings: { monthlyBudgetCents: 0, theme: 'dark', language: 'de' },
  };
}

describe('mergeDuplicateTransactions', () => {
  it('returns the same object when no reference repeats', () => {
    const input = data([
      tx('a'),
      tx('b', { externalId: 'ref-2' }),
      tx('c', { externalId: undefined }),
    ]);
    expect(mergeDuplicateTransactions(input)).toBe(input);
  });

  it('keeps the lowest id and the category the user picked over Other', () => {
    const out = mergeDuplicateTransactions(
      data([tx('b', { categoryId: 'food' }), tx('a', { categoryId: 'other' })]),
    );
    expect(out.transactions.map((t) => t.id)).toEqual(['a']);
    expect(out.transactions[0].categoryId).toBe('food');
  });

  it('takes a purpose and receipt from the dropped copy', () => {
    const out = mergeDuplicateTransactions(
      data([tx('a'), tx('b', { purpose: 'Rolls', receipt: 'r.png' })]),
    );
    expect(out.transactions).toEqual([tx('a', { purpose: 'Rolls', receipt: 'r.png' })]);
  });

  it('leaves entries without a reference alone, even when identical', () => {
    const out = mergeDuplicateTransactions(
      data([tx('a', { externalId: undefined }), tx('b', { externalId: undefined })]),
    );
    expect(out.transactions).toHaveLength(2);
  });

  it('collapses deposits by reference too', () => {
    const dep = (id: string) => ({
      id,
      amountCents: 1000,
      date: '2026-12-01',
      payee: 'Employer',
      externalId: 'ref-9',
    });
    const out = mergeDuplicateTransactions(data([], [dep('y'), dep('x')]));
    expect(out.deposits?.map((d) => d.id)).toEqual(['x']);
  });

  it('prefers an existing category over a deleted one', () => {
    const out = mergeDuplicateTransactions(
      data([tx('a', { categoryId: 'gone' }), tx('b', { categoryId: 'food' })]),
    );
    expect(out.transactions[0].categoryId).toBe('food');
  });

  it('keeps a split made on any copy together with its category', () => {
    const splits = [
      { categoryId: 'food', amountCents: 150 },
      { categoryId: 'other', amountCents: 300 },
    ];
    const out = mergeDuplicateTransactions(
      data([tx('a', { categoryId: 'other' }), tx('b', { categoryId: 'other', splits })]),
    );
    expect(out.transactions).toEqual([tx('a', { categoryId: 'other', splits })]);
  });

  it('ignores a split that does not add up to the amount', () => {
    const splits = [
      { categoryId: 'food', amountCents: 100 },
      { categoryId: 'other', amountCents: 100 },
    ];
    const out = mergeDuplicateTransactions(data([tx('a'), tx('b', { splits })]));
    expect(out.transactions[0].splits).toBeUndefined();
  });
});

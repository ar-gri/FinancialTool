import { Transaction } from './model';
import {
  activeCriteria,
  EMPTY_FILTER,
  filterTransactions,
  isFilterActive,
  TransactionFilter,
} from './transaction-filter';

function tx(id: string, over: Partial<Transaction>): Transaction {
  return {
    id,
    amountCents: 1000,
    categoryId: 'food',
    date: '2026-11-10',
    note: '',
    source: 'manual',
    ...over,
  };
}

const rewe = tx('a', { note: 'REWE Markt Wocheneinkauf', amountCents: 4250, date: '2026-11-03' });
const bahn = tx('b', { note: 'Deutsche Bahn Ticket', amountCents: 8990, categoryId: 'travel' });
const cafe = tx('c', { note: 'Café Luise', amountCents: 450, date: '2026-11-10' });
const all = [rewe, bahn, cafe];

const filter = (over: Partial<TransactionFilter>): TransactionFilter => ({
  ...EMPTY_FILTER,
  ...over,
});
const ids = (list: Transaction[]) => list.map((t) => t.id);

describe('filterTransactions', () => {
  it('returns everything for the empty filter, newest first', () => {
    expect(ids(filterTransactions(all, EMPTY_FILTER))).toEqual(['b', 'c', 'a']);
  });

  it('does not change the input order', () => {
    filterTransactions(all, EMPTY_FILTER);
    expect(ids(all)).toEqual(['a', 'b', 'c']);
  });

  it('matches text case-insensitively in the note', () => {
    expect(ids(filterTransactions(all, filter({ text: 'rewe' })))).toEqual(['a']);
    expect(ids(filterTransactions(all, filter({ text: 'LUISE' })))).toEqual(['c']);
  });

  it('requires every word of the text, in any order', () => {
    expect(ids(filterTransactions(all, filter({ text: 'ticket bahn' })))).toEqual(['b']);
    expect(filterTransactions(all, filter({ text: 'bahn rewe' }))).toEqual([]);
  });

  it('ignores blank text', () => {
    expect(filterTransactions(all, filter({ text: '   ' }))).toHaveLength(3);
  });

  it('filters by category', () => {
    expect(ids(filterTransactions(all, filter({ categoryId: 'travel' })))).toEqual(['b']);
    expect(filterTransactions(all, filter({ categoryId: 'none' }))).toEqual([]);
  });

  it('treats the amount range as inclusive', () => {
    expect(ids(filterTransactions(all, filter({ minCents: 450, maxCents: 4250 })))).toEqual([
      'c',
      'a',
    ]);
    expect(ids(filterTransactions(all, filter({ minCents: 5000 })))).toEqual(['b']);
    expect(ids(filterTransactions(all, filter({ maxCents: 449 })))).toEqual([]);
  });

  it('treats the date range as inclusive', () => {
    expect(ids(filterTransactions(all, filter({ from: '2026-11-03', to: '2026-11-03' })))).toEqual([
      'a',
    ]);
    expect(ids(filterTransactions(all, filter({ from: '2026-11-04' })))).toEqual(['b', 'c']);
    expect(ids(filterTransactions(all, filter({ to: '2026-11-09' })))).toEqual(['a']);
  });

  it('combines all criteria', () => {
    const f = filter({ text: 'e', categoryId: 'food', minCents: 1000, from: '2026-11-01' });
    expect(ids(filterTransactions(all, f))).toEqual(['a']);
  });

  it('returns nothing when the range is reversed', () => {
    expect(filterTransactions(all, filter({ minCents: 9000, maxCents: 100 }))).toEqual([]);
    expect(filterTransactions(all, filter({ from: '2026-12-01', to: '2026-01-01' }))).toEqual([]);
  });

  it('handles an empty list', () => {
    expect(filterTransactions([], filter({ text: 'x' }))).toEqual([]);
  });
});

describe('activeCriteria', () => {
  it('is empty for the empty filter', () => {
    expect(activeCriteria(EMPTY_FILTER)).toEqual([]);
    expect(isFilterActive(EMPTY_FILTER)).toBe(false);
  });

  it('lists restricting criteria in display order and skips blank text', () => {
    expect(activeCriteria(filter({ text: '  ', to: '2026-11-30', minCents: 0 }))).toEqual([
      'minCents',
      'to',
    ]);
    expect(isFilterActive(filter({ text: 'a', categoryId: 'food' }))).toBe(true);
    expect(activeCriteria(filter({ text: 'a', categoryId: 'food' }))).toEqual([
      'text',
      'categoryId',
    ]);
  });
});

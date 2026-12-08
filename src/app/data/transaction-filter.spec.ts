import { Transaction } from './model';
import {
  activeCriteria,
  EMPTY_FILTER,
  filterTransactions,
  isFilterActive,
  toRows,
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
  it('keeps only expenses or only income by kind', () => {
    const rows = toRows(
      [rewe],
      [{ id: 'd', amountCents: 500, date: '2026-11-04', payee: 'Refund' }],
    );
    expect(filterTransactions(rows, filter({ kind: 'expense' })).map((r) => r.id)).toEqual(['a']);
    expect(filterTransactions(rows, filter({ kind: 'income' })).map((r) => r.id)).toEqual(['d']);
  });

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

describe('toRows', () => {
  it('signs expenses negative, keeps income positive and maps a missing category to null', () => {
    const rows = toRows(
      [tx('e', { amountCents: 1250, note: 'Lunch' })],
      [
        { id: 'i', amountCents: 5000, date: '2026-11-04', payee: 'Gift' },
        { id: 'j', amountCents: 100, date: '2026-11-04', payee: 'X', categoryId: 'food' },
      ],
    );
    expect(rows.map((r) => [r.id, r.kind, r.amountCents, r.categoryId, r.note])).toEqual([
      ['e', 'expense', -1250, 'food', 'Lunch'],
      ['i', 'income', 5000, null, 'Gift'],
      ['j', 'income', 100, 'food', 'X'],
    ]);
  });

  it('marks only entries added in the app as deletable', () => {
    const rows = toRows(
      [
        tx('m', {}),
        tx('r', { source: 'recurring' }),
        tx('i', { source: 'import' }),
        tx('b', { externalId: 'ref' }),
      ],
      [
        { id: 'd1', amountCents: 1, date: '2026-11-04', payee: 'Manual' },
        { id: 'd2', amountCents: 1, date: '2026-11-04', payee: 'Bank', externalId: 'ref' },
      ],
    );
    expect(rows.map((r) => [r.id, r.deletable])).toEqual([
      ['m', true],
      ['r', true],
      ['i', false],
      ['b', false],
      ['d1', true],
      ['d2', false],
    ]);
  });

  it('compares amount bounds by size, so expenses and income filter alike', () => {
    const rows = toRows(
      [tx('e', { amountCents: 1250 })],
      [{ id: 'i', amountCents: 5000, date: '2026-11-04', payee: '' }],
    );
    const hit = filterTransactions(rows, filter({ minCents: 1000, maxCents: 2000 }));
    expect(hit.map((r) => r.id)).toEqual(['e']);
  });
});

describe('purpose text', () => {
  const paypal = tx('p', { note: 'PayPal', purpose: 'Ihr Einkauf bei ZALANDO' });

  it('matches words of the note and the purpose together', () => {
    expect(filterTransactions([paypal, rewe], filter({ text: 'zalando' }))).toEqual([paypal]);
    expect(filterTransactions([paypal, rewe], filter({ text: 'paypal einkauf' }))).toEqual([
      paypal,
    ]);
  });

  it('carries the purpose of expenses and deposits into the rows', () => {
    const rows = toRows(
      [paypal, rewe],
      [{ id: 'd', amountCents: 100, date: '2026-11-01', payee: 'Boss', purpose: 'Lohn' }],
    );
    expect(rows.map((r) => r.purpose)).toEqual(['Ihr Einkauf bei ZALANDO', undefined, 'Lohn']);
  });
});

describe('split transactions in the list', () => {
  const splits = [
    { categoryId: 'food', amountCents: 700 },
    { categoryId: 'home', amountCents: 300 },
  ];
  const receipt = tx('s', { note: 'Supermarket', amountCents: 1000, splits });

  it('shows one row with its parts', () => {
    const rows = toRows([receipt], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].amountCents).toBe(-1000);
    expect(rows[0].splits).toEqual(splits);
  });

  it('leaves out a split that does not add up', () => {
    const [row] = toRows([{ ...receipt, amountCents: 1200 }], []);
    expect(row.splits).toBeUndefined();
  });

  it('finds the row by the category of any part', () => {
    const rows = toRows([receipt], []);
    expect(filterTransactions(rows, filter({ categoryId: 'home' }))).toHaveLength(1);
    expect(filterTransactions(rows, filter({ categoryId: 'fun' }))).toHaveLength(0);
  });

  it('hides the row from a fixed-cost exclusion only when every part is excluded', () => {
    const rows = toRows([receipt], []);
    expect(filterTransactions(rows, filter({ excludeCategoryIds: ['home'] }))).toHaveLength(1);
    expect(filterTransactions(rows, filter({ excludeCategoryIds: ['home', 'food'] }))).toHaveLength(
      0,
    );
  });
});

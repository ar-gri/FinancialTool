import { Category, Deposit, SavingsTransfer, Transaction } from '../data/model';
import {
  biggestExpenses,
  hasActivity,
  monthIncome,
  monthSaved,
  monthSpent,
  overBudgetCategories,
  previousMonth,
} from './reflection-prefill';

const category = (id: string, over: Partial<Category> = {}): Category => ({
  id,
  name: id,
  icon: 'x',
  color: '#000',
  monthlyLimitCents: null,
  ...over,
});
const tx = (id: string, amountCents: number, date: string, over: Partial<Transaction> = {}) =>
  ({
    id,
    amountCents,
    categoryId: 'food',
    date,
    note: '',
    source: 'manual',
    ...over,
  }) as Transaction;
const deposit = (id: string, amountCents: number, date: string): Deposit => ({
  id,
  amountCents,
  date,
  payee: 'Employer',
});
const transfer = (id: string, amountCents: number, date: string): SavingsTransfer => ({
  id,
  amountCents,
  date,
});

describe('previousMonth', () => {
  it('is the month before today and rolls back over the new year', () => {
    expect(previousMonth(new Date('2026-12-02T10:00:00'))).toBe('2026-11');
    expect(previousMonth(new Date('2027-01-01T00:00:00'))).toBe('2026-12');
  });
});

describe('monthIncome and monthSpent', () => {
  it('count only the month, including its first and last day', () => {
    const deposits = [
      deposit('a', 100000, '2026-11-01'),
      deposit('b', 5000, '2026-11-30'),
      deposit('c', 999, '2026-12-01'),
    ];
    expect(monthIncome(deposits, '2026-11')).toBe(105000);
    const txs = [
      tx('a', 300, '2026-10-31'),
      tx('b', 400, '2026-11-30'),
      tx('c', 500, '2026-12-01'),
    ];
    expect(monthSpent(txs, '2026-11')).toBe(400);
  });

  it('are 0 for an empty month', () => {
    expect(monthIncome([], '2026-11')).toBe(0);
    expect(monthSpent([], '2026-11')).toBe(0);
  });
});

describe('monthSaved', () => {
  it('sums the savings transfers of the month when there are any', () => {
    const transfers = [transfer('a', 5000, '2026-11-05'), transfer('b', 2000, '2026-10-30')];
    const saved = monthSaved(transfers, [deposit('d', 100000, '2026-11-01')], [], '2026-11');
    expect(saved).toBe(5000);
  });

  it('falls back to income minus spending without transfers', () => {
    const saved = monthSaved(
      [],
      [deposit('d', 100000, '2026-11-01')],
      [tx('a', 30000, '2026-11-03')],
      '2026-11',
    );
    expect(saved).toBe(70000);
  });

  it('never goes below 0 when spending is higher than income', () => {
    expect(monthSaved([], [], [tx('a', 3000, '2026-11-03')], '2026-11')).toBe(0);
  });
});

describe('overBudgetCategories', () => {
  const txs = [
    tx('a', 12000, '2026-11-03', { categoryId: 'food' }),
    tx('b', 30000, '2026-11-04', { categoryId: 'fun' }),
    tx('c', 10000, '2026-11-05', { categoryId: 'rent' }),
    tx('d', 90000, '2026-11-06', { categoryId: 'paused' }),
  ];
  const categories = [
    category('food', { monthlyLimitCents: 10000 }),
    category('fun', { monthlyLimitCents: 10000 }),
    category('rent', { monthlyLimitCents: 10000 }),
    category('paused', { monthlyLimitCents: 10000, paused: true }),
    category('free'),
  ];

  it('lists categories over their limit, the largest overspend first', () => {
    const over = overBudgetCategories(categories, txs, '2026-11');
    expect(over.map((o) => o.category.id)).toEqual(['fun', 'food']);
  });

  it('ignores categories exactly at the limit, paused ones and ones without a limit', () => {
    const ids = overBudgetCategories(categories, txs, '2026-11').map((o) => o.category.id);
    expect(ids).not.toContain('rent');
    expect(ids).not.toContain('paused');
    expect(ids).not.toContain('free');
  });

  it('is empty for another month', () => {
    expect(overBudgetCategories(categories, txs, '2026-10')).toEqual([]);
  });
});

describe('biggestExpenses', () => {
  it('returns the largest of the month first, without recurring bookings', () => {
    const txs = [
      tx('small', 500, '2026-11-02'),
      tx('rent', 90000, '2026-11-01', { source: 'recurring' }),
      tx('big', 8000, '2026-11-10'),
      tx('mid', 3000, '2026-11-30'),
      tx('other', 99999, '2026-12-01'),
    ];
    expect(biggestExpenses(txs, '2026-11').map((t) => t.id)).toEqual(['big', 'mid', 'small']);
  });

  it('limits the list to the requested count and handles a split expense as one entry', () => {
    const split = tx('split', 9000, '2026-11-02', {
      splits: [
        { categoryId: 'food', amountCents: 5000 },
        { categoryId: 'fun', amountCents: 4000 },
      ],
    });
    const txs = [split, tx('a', 100, '2026-11-03'), tx('b', 200, '2026-11-03')];
    expect(biggestExpenses(txs, '2026-11', 2).map((t) => t.id)).toEqual(['split', 'b']);
  });

  it('is empty for an empty month', () => {
    expect(biggestExpenses([], '2026-11')).toEqual([]);
  });
});

describe('hasActivity', () => {
  it('is true with an expense or an income in the month', () => {
    expect(hasActivity([tx('a', 1, '2026-11-02')], [], '2026-11')).toBe(true);
    expect(hasActivity([], [deposit('d', 1, '2026-11-02')], '2026-11')).toBe(true);
  });

  it('is false for a month with neither', () => {
    expect(
      hasActivity([tx('a', 1, '2026-10-31')], [deposit('d', 1, '2026-12-01')], '2026-11'),
    ).toBe(false);
  });
});

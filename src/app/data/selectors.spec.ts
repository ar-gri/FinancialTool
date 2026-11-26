import { Category, Transaction } from './model';
import { budgetLimits, categorySpend, monthOf, monthTotal, recentTransactions } from './selectors';

const food: Category = {
  id: 'food',
  name: 'Dining',
  icon: '食',
  color: '#f3b6c2',
  monthlyLimitCents: 25000,
};
const rent: Category = {
  id: 'rent',
  name: 'Rent',
  icon: '家',
  color: '#9db0dd',
  monthlyLimitCents: null,
};

function tx(id: string, categoryId: string, date: string, amountCents: number): Transaction {
  return { id, categoryId, date, amountCents, note: '', source: 'manual' };
}

const transactions = [
  tx('a', 'food', '2026-11-20', 4620),
  tx('b', 'rent', '2026-11-01', 78000),
  tx('c', 'food', '2026-10-31', 1000),
  tx('d', 'food', '2026-11-20', 500),
];

describe('selectors', () => {
  it('extracts the month key from a date', () => {
    expect(monthOf('2026-11-20')).toBe('2026-11');
  });

  it('sums only the requested month', () => {
    expect(monthTotal(transactions, '2026-11')).toBe(4620 + 78000 + 500);
  });

  it('returns zero totals and empty lists for a month without transactions', () => {
    expect(monthTotal(transactions, '2025-01')).toBe(0);
    expect(categorySpend([food], transactions, '2025-01')).toEqual([
      { category: food, spentCents: 0, usedRatio: 0 },
    ]);
    expect(recentTransactions([], 5)).toEqual([]);
  });

  it('sums spend per category and computes the used ratio against the limit', () => {
    const result = categorySpend([food, rent], transactions, '2026-11');
    expect(result[0].spentCents).toBe(5120);
    expect(result[0].usedRatio).toBeCloseTo(0.2048);
    expect(result[1]).toEqual({ category: rent, spentCents: 78000, usedRatio: null });
  });

  it('lists the newest transactions first and honors the count', () => {
    expect(recentTransactions(transactions, 3).map((t) => t.id)).toEqual(['d', 'a', 'b']);
  });

  it('derives budget limits from categories that have one', () => {
    expect(budgetLimits([food, rent])).toEqual([{ categoryId: 'food', limitCents: 25000 }]);
  });
});

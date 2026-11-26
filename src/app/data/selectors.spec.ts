import { Category, Transaction } from './model';
import {
  budgetLimits,
  budgetStatus,
  budgetWarning,
  categorySpend,
  monthOf,
  monthTotal,
  recentTransactions,
  totalBudget,
} from './selectors';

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

  describe('budgetWarning', () => {
    const spend = (category: Category, spentCents: number) => ({
      category,
      spentCents,
      usedRatio: category.monthlyLimitCents ? spentCents / category.monthlyLimitCents : null,
    });

    it('returns null without limited categories', () => {
      expect(budgetWarning([spend(rent, 78000)])).toBeNull();
      expect(budgetWarning([])).toBeNull();
    });

    it('returns null below 80 percent', () => {
      expect(budgetWarning([spend(food, 19999)])).toBeNull();
    });

    it('returns the category at or above 80 percent', () => {
      expect(budgetWarning([spend(food, 20000)])?.category.id).toBe('food');
    });

    it('returns the category over its limit, with the highest ratio winning', () => {
      const travel = { ...food, id: 'travel', monthlyLimitCents: 10000 };
      const result = budgetWarning([spend(food, 23750), spend(travel, 11200), spend(rent, 1)]);
      expect(result?.category.id).toBe('travel');
    });
  });
});

describe('budgetStatus', () => {
  it('has no status without a limit', () => {
    expect(budgetStatus(500, null)).toEqual({ kind: 'none' });
  });

  it('is on track below 90%', () => {
    expect(budgetStatus(8999, 10000)).toEqual({ kind: 'ok' });
    expect(budgetStatus(0, 10000)).toEqual({ kind: 'ok' });
  });

  it('is almost full from 90% up to and including the limit', () => {
    expect(budgetStatus(9000, 10000)).toEqual({ kind: 'almost' });
    expect(budgetStatus(10000, 10000)).toEqual({ kind: 'almost' });
  });

  it('is over by the excess above the limit', () => {
    expect(budgetStatus(10001, 10000)).toEqual({ kind: 'over', overCents: 1 });
    expect(budgetStatus(12550, 10000)).toEqual({ kind: 'over', overCents: 2550 });
  });
});

describe('totalBudget', () => {
  it('sums the limits and skips categories without one', () => {
    expect(totalBudget([food, rent])).toBe(25000);
    expect(totalBudget([])).toBe(0);
  });
});

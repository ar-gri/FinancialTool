import { Category, Transaction } from './model';
import {
  budgetLimits,
  budgetStatus,
  budgetWarning,
  categorySpend,
  monthOf,
  monthTotal,
  monthlyAverage,
  recentTransactions,
  totalBudget,
  yearCategoryShares,
  yearMonthTotals,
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

describe('year selectors', () => {
  const cat = (id: string): Category => ({
    id,
    name: id,
    icon: id,
    color: '#000',
    monthlyLimitCents: null,
  });
  const cats = ['big', 'a', 'b', 'c'].map(cat);

  it('sums per month and keeps year boundaries apart', () => {
    const totals = yearMonthTotals(
      [
        tx('1', 'big', '2025-12-31', 100),
        tx('2', 'big', '2026-01-01', 200),
        tx('3', 'big', '2026-01-15', 50),
        tx('4', 'big', '2026-12-31', 700),
        tx('5', 'big', '2027-01-01', 900),
      ],
      2026,
    );
    expect(totals).toHaveLength(12);
    expect(totals[0]).toBe(250);
    expect(totals[11]).toBe(700);
    expect(totals.slice(1, 11).every((c) => c === 0)).toBe(true);
  });

  it('returns twelve zeros for a year without transactions', () => {
    expect(yearMonthTotals([], 2026)).toEqual(Array(12).fill(0));
  });

  it('averages over elapsed months only', () => {
    expect(monthlyAverage(1200, 2025, 2026, 11)).toBe(100);
    expect(monthlyAverage(1100, 2026, 2026, 11)).toBe(100);
    expect(monthlyAverage(0, 2027, 2026, 11)).toBe(0);
  });

  it('returns no shares without transactions', () => {
    expect(yearCategoryShares(cats, [], 2026)).toEqual([]);
  });

  it('sorts by spend and groups two or more small categories as Other', () => {
    const shares = yearCategoryShares(
      cats,
      [
        tx('1', 'a', '2026-02-01', 20),
        tx('2', 'big', '2026-02-01', 950),
        tx('3', 'b', '2026-03-01', 30),
      ],
      2026,
    );
    expect(shares.map((s) => s.category?.id ?? null)).toEqual(['big', null]);
    expect(shares[1].spentCents).toBe(50);
    expect(shares.reduce((sum, s) => sum + s.spentCents, 0)).toBe(1000);
    expect(shares.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1);
  });

  it('keeps a single small category under its own name', () => {
    const shares = yearCategoryShares(
      cats,
      [tx('1', 'a', '2026-02-01', 20), tx('2', 'big', '2026-02-01', 980)],
      2026,
    );
    expect(shares.map((s) => s.category?.id)).toEqual(['big', 'a']);
  });
});

import { Category, Transaction } from './model';
import {
  budgetLimits,
  budgetStatus,
  budgetWarning,
  fixedCostTransactions,
  isVariableCategory,
  limitInMonth,
  categorySpend,
  categoryComparison,
  monthOf,
  monthTotal,
  monthlyAverage,
  pocketCarryIn,
  pocketMoneyTotal,
  pocketSpentBy,
  pocketSpentTotal,
  rolloverCents,
  sortBudgetCards,
  sortBySpent,
  spendStatus,
  totalBudget,
  warningRatioOf,
  withLimitFrom,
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
      { category: food, spentCents: 0, limitCents: 25000, rolloverCents: 0, usedRatio: 0 },
    ]);
  });

  it('sums spend per category and computes the used ratio against the limit', () => {
    const result = categorySpend([food, rent], transactions, '2026-11');
    expect(result[0].spentCents).toBe(5120);
    expect(result[0].usedRatio).toBeCloseTo(0.2048);
    expect(result[1]).toEqual({
      category: rent,
      spentCents: 78000,
      limitCents: null,
      rolloverCents: 0,
      usedRatio: null,
    });
  });

  it('orders categories from most to least spent, keeping the order on ties', () => {
    const spends = categorySpend([food, rent], transactions, '2026-11');
    expect(sortBySpent(spends).map((s) => s.category.id)).toEqual(['rent', 'food']);
    const empty = categorySpend([food, rent], transactions, '2025-01');
    expect(sortBySpent(empty).map((s) => s.category.id)).toEqual(['food', 'rent']);
  });

  describe('sortBudgetCards', () => {
    const card = (
      name: string,
      variable: boolean,
      usedRatio: number | null,
      spentCents = 0,
      paused = false,
    ) => ({
      category: { ...food, id: name, name, variable, paused },
      spentCents,
      limitCents: null,
      rolloverCents: 0,
      usedRatio,
    });
    const order = (cards: ReturnType<typeof card>[]) =>
      sortBudgetCards(cards).map((c) => c.category.id);

    it('puts variable budgets first, most used up first', () => {
      expect(order([card('a', true, 0.2), card('b', true, 0.9), card('c', true, 0.5)])).toEqual([
        'b',
        'c',
        'a',
      ]);
    });

    it('lists fixed budgets after variable ones, least used up first', () => {
      expect(order([card('f1', false, 0.9), card('v', true, 0.1), card('f2', false, 0.3)])).toEqual(
        ['v', 'f2', 'f1'],
      );
    });

    it('puts budgets without a limit and paused ones last in their group', () => {
      expect(
        order([
          card('none', true, null),
          card('paused', true, 0.95, 0, true),
          card('ok', true, 0.1),
          card('fixedNone', false, null),
          card('fixedOk', false, 0.8),
        ]),
      ).toEqual(['ok', 'none', 'paused', 'fixedOk', 'fixedNone']);
    });

    it('breaks ties by higher spend, then name', () => {
      expect(
        order([card('b', true, 0.5, 100), card('c', true, 0.5, 300), card('a', true, 0.5, 100)]),
      ).toEqual(['c', 'a', 'b']);
    });
  });

  it('derives budget limits from categories that have one', () => {
    expect(budgetLimits([food, rent])).toEqual([{ categoryId: 'food', limitCents: 25000 }]);
  });

  describe('budgetWarning', () => {
    const spend = (category: Category, spentCents: number) => ({
      category,
      spentCents,
      limitCents: category.monthlyLimitCents,
      rolloverCents: 0,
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

    it('uses the category warning share and skips paused categories', () => {
      expect(budgetWarning([spend({ ...food, warningPercent: 50 }, 12500)])?.category.id).toBe(
        'food',
      );
      expect(budgetWarning([spend({ ...food, warningPercent: 95 }, 20000)])).toBeNull();
      expect(budgetWarning([spend({ ...food, paused: true }, 30000)])).toBeNull();
    });

    it('does not let a category below its own threshold hide one that is in warning', () => {
      const calm = { ...food, id: 'calm', warningPercent: 90 };
      expect(budgetWarning([spend(calm, 21250), spend(food, 20500)])?.category.id).toBe('food');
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

  it('is on track below 80%', () => {
    expect(budgetStatus(7999, 10000)).toEqual({ kind: 'ok' });
    expect(budgetStatus(0, 10000)).toEqual({ kind: 'ok' });
  });

  it('is in the warning state from 80% up to the limit', () => {
    expect(budgetStatus(8000, 10000)).toEqual({ kind: 'warning' });
    expect(budgetStatus(9999, 10000)).toEqual({ kind: 'warning' });
  });

  it('is over budget from 100%, with the excess above the limit', () => {
    expect(budgetStatus(10000, 10000)).toEqual({ kind: 'over', overCents: 0 });
    expect(budgetStatus(10001, 10000)).toEqual({ kind: 'over', overCents: 1 });
    expect(budgetStatus(12550, 10000)).toEqual({ kind: 'over', overCents: 2550 });
  });
});

describe('per-category budget settings', () => {
  const spend = (category: Category, spentCents: number) => ({
    category,
    spentCents,
    limitCents: category.monthlyLimitCents,
    rolloverCents: 0,
    usedRatio: spentCents / (category.monthlyLimitCents ?? 1),
  });

  it('defaults the warning share to 80 percent', () => {
    expect(warningRatioOf(food)).toBe(0.8);
    expect(warningRatioOf({ ...food, warningPercent: 60 })).toBe(0.6);
  });

  it('moves the warning state with the category threshold', () => {
    expect(budgetStatus(6000, 10000, 0.6)).toEqual({ kind: 'warning' });
    expect(spendStatus(spend({ ...food, warningPercent: 90 }, 20000))).toEqual({ kind: 'ok' });
  });

  it('has no status while paused, even when over the limit', () => {
    expect(spendStatus(spend({ ...food, paused: true }, 99999))).toEqual({ kind: 'none' });
    expect(spendStatus(spend(food, 25000))).toEqual({ kind: 'over', overCents: 0 });
  });

  it('drops the carry for the reset month and earlier but not for later months', () => {
    const rolling: Category = { ...food, rollover: true, rolloverResetMonth: '2026-11' };
    expect(rolloverCents(rolling, [], '2026-11')).toBe(0);
    expect(rolloverCents(rolling, [], '2026-10')).toBe(0);
    expect(rolloverCents(rolling, [], '2026-12')).toBe(25000);
  });
});

describe('rollover', () => {
  const rolling: Category = { ...food, monthlyLimitCents: 10000, rollover: true };
  const txs = [
    tx('a', 'food', '2026-10-05', 6000),
    tx('b', 'food', '2026-10-20', 1500),
    tx('c', 'other', '2026-10-06', 9000),
    tx('d', 'food', '2026-11-03', 4000),
  ];

  it('carries what the previous month left unspent', () => {
    expect(rolloverCents(rolling, txs, '2026-11')).toBe(2500);
  });

  it('carries nothing when the previous month was at or over the limit', () => {
    expect(rolloverCents(rolling, [tx('a', 'food', '2026-10-05', 10000)], '2026-11')).toBe(0);
    expect(rolloverCents(rolling, [tx('a', 'food', '2026-10-05', 12000)], '2026-11')).toBe(0);
  });

  it('carries the whole limit after a month without spend', () => {
    expect(rolloverCents(rolling, [], '2026-11')).toBe(10000);
  });

  it('rolls over from December into January', () => {
    expect(rolloverCents(rolling, [tx('a', 'food', '2026-12-05', 3000)], '2027-01')).toBe(7000);
  });

  it('is 0 when rollover is off or the category has no limit', () => {
    expect(rolloverCents({ ...rolling, rollover: false }, txs, '2026-11')).toBe(0);
    expect(rolloverCents({ ...rolling, rollover: undefined }, txs, '2026-11')).toBe(0);
    expect(rolloverCents({ ...rolling, monthlyLimitCents: null }, txs, '2026-11')).toBe(0);
  });

  it('adds the carry to the limit in categorySpend, shifting thresholds', () => {
    const [entry] = categorySpend([rolling], txs, '2026-11');
    expect(entry.rolloverCents).toBe(2500);
    expect(entry.limitCents).toBe(12500);
    expect(entry.usedRatio).toBeCloseTo(4000 / 12500);
    expect(budgetStatus(10000, entry.limitCents)).toEqual({ kind: 'warning' });
    expect(budgetStatus(10000, rolling.monthlyLimitCents)).toEqual({ kind: 'over', overCents: 0 });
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

describe('pocketMoneyTotal', () => {
  it('sums all entries and is 0 without entries', () => {
    expect(pocketMoneyTotal([])).toBe(0);
    expect(
      pocketMoneyTotal([
        { id: 'a', name: 'Anna', amountCents: 2000 },
        { id: 'b', name: 'Ben', amountCents: 1550 },
      ]),
    ).toBe(3550);
  });
});

describe('isVariableCategory', () => {
  it('uses the explicit choice first', () => {
    expect(isVariableCategory({ ...rent, variable: true })).toBe(true);
    expect(isVariableCategory({ ...food, variable: false })).toBe(false);
  });

  it('is fixed for the default names Rent and Subscriptions without a choice, variable otherwise', () => {
    expect(isVariableCategory(rent)).toBe(false);
    expect(isVariableCategory({ ...rent, name: ' Miete ' })).toBe(false);
    expect(isVariableCategory({ ...rent, name: 'Subscriptions' })).toBe(false);
    expect(isVariableCategory({ ...rent, name: 'Abos' })).toBe(false);
    expect(isVariableCategory(food)).toBe(true);
  });
});

describe('pocketSpentTotal', () => {
  it('sums the spends of one month only', () => {
    const spends = [
      { id: 'a', amountCents: 2500, date: '2026-11-03', note: 'Game X' },
      { id: 'b', amountCents: 500, date: '2026-11-20', note: '' },
      { id: 'c', amountCents: 900, date: '2026-10-31', note: '' },
    ];
    expect(pocketSpentTotal(spends, '2026-11')).toBe(3000);
    expect(pocketSpentTotal([], '2026-11')).toBe(0);
  });
});

describe('pocketSpentBy', () => {
  it('sums one person’s spends of one month only', () => {
    const spends = [
      { id: 'a', amountCents: 2500, date: '2026-11-03', pocketId: 'p1', note: '' },
      { id: 'b', amountCents: 500, date: '2026-11-20', pocketId: 'p2', note: '' },
      { id: 'c', amountCents: 900, date: '2026-10-31', pocketId: 'p1', note: '' },
      { id: 'd', amountCents: 100, date: '2026-11-21', note: '' },
    ];
    expect(pocketSpentBy(spends, 'p1', '2026-11')).toBe(2500);
    expect(pocketSpentBy(spends, 'p2', '2026-11')).toBe(500);
  });
});

describe('pocketCarryIn', () => {
  const anna = { id: 'p1', name: 'Anna', amountCents: 2000 };
  const spend = (id: string, date: string, amountCents: number, pocketId = 'p1') => ({
    id,
    amountCents,
    date,
    pocketId,
    note: '',
  });

  it('carries nothing into December 2026 or any earlier month', () => {
    const spends = [spend('a', '2026-11-03', 500)];
    expect(pocketCarryIn(anna, spends, '2026-10')).toBe(0);
    expect(pocketCarryIn(anna, spends, '2026-11')).toBe(0);
    expect(pocketCarryIn(anna, spends, '2026-12')).toBe(0);
  });

  it('carries the December 2026 leftover into January 2027', () => {
    const spends = [spend('a', '2026-11-03', 500), spend('b', '2026-12-10', 1200)];
    expect(pocketCarryIn(anna, spends, '2027-01')).toBe(800);
  });

  it('keeps carrying month after month, including what was carried in', () => {
    const spends = [
      spend('a', '2026-12-10', 1500),
      spend('b', '2027-01-05', 1000),
      spend('c', '2027-02-05', 300, 'p2'),
    ];
    expect(pocketCarryIn(anna, spends, '2027-02')).toBe(500 + 1000);
    expect(pocketCarryIn(anna, spends, '2027-03')).toBe(1500 + 2000);
    expect(pocketCarryIn(anna, [], '2028-01')).toBe(13 * 2000);
  });

  it('carries 0, not a negative amount, after an overspent month', () => {
    const spends = [spend('a', '2026-12-10', 3500)];
    expect(pocketCarryIn(anna, spends, '2027-01')).toBe(0);
    expect(pocketCarryIn(anna, spends, '2027-02')).toBe(2000);
  });
});

describe('fixedCostTransactions', () => {
  it("lists the month's transactions of fixed categories, newest first, without recurring bookings", () => {
    const list = [
      tx('a', 'food', '2026-11-20', 4620),
      tx('b', 'rent', '2026-11-01', 78000),
      tx('c', 'rent', '2026-10-01', 78000),
      { ...tx('d', 'rent', '2026-11-03', 100), source: 'recurring' as const },
      tx('e', 'rent', '2026-11-15', 200),
    ];
    expect(fixedCostTransactions([food, rent], list, '2026-11').map((t) => t.id)).toEqual([
      'e',
      'b',
    ]);
  });

  it('honours an explicit fixed choice on a custom category', () => {
    const gym = { ...food, id: 'gym', variable: false };
    const list = [tx('a', 'gym', '2026-11-02', 3000), tx('b', 'food', '2026-11-02', 500)];
    expect(fixedCostTransactions([food, gym], list, '2026-11').map((t) => t.id)).toEqual(['a']);
  });
});

describe('split transactions', () => {
  const home: Category = { ...food, id: 'home', name: 'Household', monthlyLimitCents: 10000 };
  const receipt: Transaction = {
    ...tx('s', 'food', '2026-11-12', 10000),
    splits: [
      { categoryId: 'food', amountCents: 7000 },
      { categoryId: 'home', amountCents: 3000 },
    ],
  };

  it('counts each part in its own category and keeps the month total', () => {
    const spend = categorySpend([food, home], [receipt], '2026-11');
    expect(spend.map((s) => [s.category.id, s.spentCents])).toEqual([
      ['food', 7000],
      ['home', 3000],
    ]);
    expect(monthTotal([receipt], '2026-11')).toBe(10000);
  });

  it('counts the parts toward the budget status of each category', () => {
    const [foodSpend, homeSpend] = categorySpend([food, home], [receipt], '2026-11');
    expect(foodSpend.usedRatio).toBeCloseTo(7000 / 25000);
    expect(homeSpend.usedRatio).toBeCloseTo(3000 / 10000);
  });

  it('counts a split that does not add up as one part in its main category', () => {
    const stale = { ...receipt, amountCents: 12000 };
    const spend = categorySpend([food, home], [stale], '2026-11');
    expect(spend.map((s) => s.spentCents)).toEqual([12000, 0]);
  });

  it('rolls over what the parts of the previous month left unspent', () => {
    const saver = { ...home, rollover: true };
    const previous = { ...receipt, date: '2026-10-12' };
    expect(rolloverCents(saver, [previous], '2026-11')).toBe(7000);
  });

  it('shares the year over the parts', () => {
    const shares = yearCategoryShares([food, home], [receipt], 2026);
    expect(shares.map((s) => [s.category?.id, s.spentCents])).toEqual([
      ['food', 7000],
      ['home', 3000],
    ]);
    expect(yearMonthTotals([receipt], 2026)[10]).toBe(10000);
  });

  it('lists only the fixed-cost parts of a split in the fixed costs', () => {
    const mixed: Transaction = {
      ...tx('m', 'rent', '2026-11-03', 9000),
      splits: [
        { categoryId: 'rent', amountCents: 8000 },
        { categoryId: 'food', amountCents: 1000 },
      ],
    };
    const [row] = fixedCostTransactions([food, rent], [mixed], '2026-11');
    expect(row.amountCents).toBe(8000);
    expect(row.categoryId).toBe('rent');
    expect(row.splits).toBeUndefined();
  });
});

describe('categoryComparison', () => {
  const rent: Category = { ...food, id: 'rent', name: 'Rent' };
  const cats = [food, rent];
  const tx = (id: string, categoryId: string, date: string, amountCents: number): Transaction => ({
    id,
    categoryId,
    date,
    amountCents,
    note: '',
    source: 'manual',
  });

  it('compares with the previous month as amount and ratio', () => {
    const rows = categoryComparison(
      cats,
      [tx('a', 'food', '2026-11-05', 10000), tx('b', 'food', '2026-12-05', 15000)],
      '2026-12',
      'previous',
    );
    expect(rows).toEqual([
      { category: food, spentCents: 15000, referenceCents: 10000, diffCents: 5000, diffRatio: 0.5 },
    ]);
  });

  it('averages the three months before, rolling over the year', () => {
    const rows = categoryComparison(
      cats,
      [
        tx('a', 'food', '2025-11-05', 3000),
        tx('b', 'food', '2025-12-05', 6000),
        tx('c', 'food', '2026-01-05', 9000),
        tx('d', 'food', '2026-02-05', 4000),
      ],
      '2026-02',
      'average3',
    );
    expect(rows[0].referenceCents).toBe(6000);
    expect(rows[0].diffCents).toBe(-2000);
  });

  it('skips months without any transaction instead of counting them as zero', () => {
    const rows = categoryComparison(
      cats,
      [tx('a', 'food', '2026-09-05', 9000), tx('b', 'food', '2026-12-05', 9000)],
      '2026-12',
      'average3',
    );
    expect(rows[0].referenceCents).toBe(9000);
    expect(rows[0].diffCents).toBe(0);
  });

  it('counts a category without spend in a month that has data as zero', () => {
    const rows = categoryComparison(
      cats,
      [
        tx('a', 'food', '2026-10-05', 3000),
        tx('b', 'rent', '2026-10-05', 5000),
        tx('c', 'rent', '2026-11-05', 5000),
        tx('d', 'food', '2026-12-05', 3000),
      ],
      '2026-12',
      'average3',
    );
    expect(rows[0].referenceCents).toBe(1500);
  });

  it('returns null figures when the reference has no data', () => {
    const rows = categoryComparison(
      cats,
      [tx('a', 'food', '2026-12-05', 3000)],
      '2026-12',
      'previous',
    );
    expect(rows).toEqual([
      { category: food, spentCents: 3000, referenceCents: null, diffCents: null, diffRatio: null },
    ]);
  });

  it('has no ratio for a category new against a reference of zero', () => {
    const rows = categoryComparison(
      cats,
      [tx('a', 'rent', '2026-11-05', 100), tx('b', 'food', '2026-12-05', 3000)],
      '2026-12',
      'previous',
    );
    const f = rows.find((r) => r.category.id === 'food')!;
    expect(f.diffCents).toBe(3000);
    expect(f.diffRatio).toBeNull();
  });

  it('keeps a category that was spent before but not now, and orders by spend', () => {
    const rows = categoryComparison(
      cats,
      [
        tx('a', 'rent', '2026-11-05', 5000),
        tx('b', 'food', '2026-11-05', 100),
        tx('c', 'food', '2026-12-05', 200),
      ],
      '2026-12',
      'previous',
    );
    expect(rows.map((r) => r.category.id)).toEqual(['food', 'rent']);
    expect(rows[1].diffCents).toBe(-5000);
    expect(rows[1].diffRatio).toBe(-1);
  });

  it('counts split parts toward their own categories', () => {
    const split: Transaction = {
      ...tx('s', 'food', '2026-11-05', 1000),
      splits: [
        { categoryId: 'food', amountCents: 400 },
        { categoryId: 'rent', amountCents: 600 },
      ],
    };
    const rows = categoryComparison(cats, [split], '2026-12', 'previous');
    expect(rows.map((r) => r.referenceCents)).toEqual([400, 600]);
  });
});

describe('limits per month', () => {
  // 250 € up to and including September 2026, 300 € in October, 400 € from November on.
  const changed: Category = {
    ...food,
    monthlyLimitCents: 40000,
    limitHistory: [
      { until: '2026-09', limitCents: 25000 },
      { until: '2026-10', limitCents: 30000 },
    ],
  };

  it('uses the limit that applied in the month asked for', () => {
    expect(limitInMonth(changed, '2025-01')).toBe(25000);
    expect(limitInMonth(changed, '2026-09')).toBe(25000);
    expect(limitInMonth(changed, '2026-10')).toBe(30000);
    expect(limitInMonth(changed, '2026-11')).toBe(40000);
    expect(limitInMonth(changed, '2027-05')).toBe(40000);
    expect(limitInMonth(changed)).toBe(40000);
    expect(limitInMonth(food, '2020-01')).toBe(25000);
  });

  it('keeps the earlier months when a limit changes', () => {
    const next = withLimitFrom(food, 30000, '2026-12');
    expect(next.monthlyLimitCents).toBe(30000);
    expect(next.limitHistory).toEqual([{ until: '2026-11', limitCents: 25000 }]);
    expect(limitInMonth(next, '2026-11')).toBe(25000);
    expect(limitInMonth(next, '2026-12')).toBe(30000);
    expect(food.limitHistory).toBeUndefined();
  });

  it('records a removed or a first limit for the earlier months too', () => {
    const removed = withLimitFrom(food, null, '2026-12');
    expect(limitInMonth(removed, '2026-11')).toBe(25000);
    expect(limitInMonth(removed, '2026-12')).toBeNull();
    const first = withLimitFrom(rent, 90000, '2026-12');
    expect(limitInMonth(first, '2026-11')).toBeNull();
    expect(limitInMonth(first, '2026-12')).toBe(90000);
  });

  it('adds no history for changes within the same month', () => {
    const once = withLimitFrom(food, 30000, '2026-12');
    const twice = withLimitFrom(once, 35000, '2026-12');
    expect(twice.monthlyLimitCents).toBe(35000);
    expect(twice.limitHistory).toEqual([{ until: '2026-11', limitCents: 25000 }]);
    // Going back to the old limit leaves nothing to remember.
    const back = withLimitFrom(twice, 25000, '2026-12');
    expect(back.monthlyLimitCents).toBe(25000);
    expect(back.limitHistory).toBeUndefined();
  });

  it('merges neighbouring periods with the same limit', () => {
    const next = withLimitFrom(changed, 50000, '2027-01');
    expect(next.limitHistory).toEqual([
      { until: '2026-09', limitCents: 25000 },
      { until: '2026-10', limitCents: 30000 },
      { until: '2026-12', limitCents: 40000 },
    ]);
    const again = withLimitFrom(next, 60000, '2027-02');
    expect(again.limitHistory!.at(-1)).toEqual({ until: '2027-01', limitCents: 50000 });
    const sameAsBefore = withLimitFrom(withLimitFrom(food, 25000, '2026-12'), 25000, '2027-01');
    expect(sameAsBefore.limitHistory).toBeUndefined();
  });

  it('returns the same object when nothing changes', () => {
    expect(withLimitFrom(food, 25000, '2026-12')).toBe(food);
    expect(withLimitFrom(changed, 40000, '2026-11')).toBe(changed);
  });

  it('sums the budget of the month asked for', () => {
    expect(totalBudget([changed, rent], '2026-09')).toBe(25000);
    expect(totalBudget([changed, rent], '2026-10')).toBe(30000);
    expect(totalBudget([changed, rent], '2026-11')).toBe(40000);
    expect(totalBudget([changed, rent])).toBe(40000);
  });

  it('gives each month its own limit in the category spend', () => {
    const [oct] = categorySpend([changed], transactions, '2026-10');
    expect(oct.limitCents).toBe(30000);
    const [nov] = categorySpend([changed], transactions, '2026-11');
    expect(nov.limitCents).toBe(40000);
  });

  it('carries over what the previous month left of the limit it had then', () => {
    const rolling: Category = { ...changed, rollover: true };
    // October had 300 € and 10 € spent.
    expect(rolloverCents(rolling, transactions, '2026-11')).toBe(30000 - 1000);
    // A month without a limit back then carries nothing, nor into one.
    const fresh = withLimitFrom({ ...rent, rollover: true }, 10000, '2026-12');
    expect(rolloverCents(fresh, transactions, '2026-12')).toBe(0);
    expect(rolloverCents(fresh, transactions, '2027-01')).toBe(10000);
    const dropped = withLimitFrom(rolling, null, '2026-12');
    expect(rolloverCents(dropped, transactions, '2026-12')).toBe(0);
  });
});

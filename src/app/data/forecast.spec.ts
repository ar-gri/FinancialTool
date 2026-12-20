import { Category, RecurringItem, Transaction } from './model';
import { detectRecurring } from './recurring-detect';
import {
  actualSpendCurve,
  budgetSpendCurve,
  categoryDailyCumulative,
  categoryForecastChart,
  dayWeight,
  expectedCumulative,
  expectedSpendCurve,
  forecastMonthEnd,
  upcomingRecurring,
  upcomingRecurringDues,
  WEEKEND_WEIGHT,
} from './forecast';

function tx(
  id: string,
  date: string,
  amountCents: number,
  source: Transaction['source'] = 'manual',
): Transaction {
  return { id, amountCents, categoryId: 'food', date, note: '', source };
}

const cats: Category[] = [
  {
    id: 'food',
    name: 'Food',
    icon: 'cart',
    color: '#fff',
    monthlyLimitCents: null,
    variable: true,
  },
  {
    id: 'rent',
    name: 'Rent',
    icon: 'home',
    color: '#fff',
    monthlyLimitCents: null,
    variable: false,
  },
];

function item(patch: Partial<RecurringItem>): RecurringItem {
  return {
    id: 'r',
    name: 'Gym',
    amountCents: 3000,
    categoryId: 'food',
    interval: 'monthly',
    dayOfMonth: 28,
    nextDue: '2026-11-28',
    paused: false,
    ...patch,
  };
}

describe('upcomingRecurring', () => {
  it('sums unbooked occurrences in the current month', () => {
    expect(upcomingRecurring([item({}), item({ id: 's', amountCents: 500 })], '2026-11-10')).toBe(
      3500,
    );
  });

  it('ignores paused items and items due in a later month', () => {
    const items = [item({ paused: true }), item({ id: 'l', nextDue: '2026-12-01', dayOfMonth: 1 })];
    expect(upcomingRecurring(items, '2026-11-10')).toBe(0);
  });

  it('counts an item that is due but not booked yet', () => {
    expect(upcomingRecurring([item({ nextDue: '2026-11-05' })], '2026-11-10')).toBe(3000);
  });

  it('counts a quarterly item whose due date falls in this month', () => {
    expect(upcomingRecurring([item({ interval: 'quarterly' })], '2026-11-10')).toBe(3000);
  });
});

describe('forecastMonthEnd', () => {
  it('projects the average daily spend over the remaining days plus recurring costs', () => {
    const f = forecastMonthEnd(
      [tx('a', '2026-11-02', 6000), tx('b', '2026-11-08', 4000)],
      cats,
      [item({})],
      100000,
      '2026-11-10',
    );
    expect(f.dailyAverageCents).toBe(1000);
    expect(f.remainingDays).toBe(20);
    expect(f.upcomingRecurringCents).toBe(3000);
    expect(f.spentCents).toBe(10000);
    expect(f.forecastCents).toBe(100000 - 10000 - 3000 - 20000);
  });

  it('keeps booked recurring transactions out of the daily average', () => {
    const f = forecastMonthEnd(
      [tx('a', '2026-11-01', 5000, 'recurring'), tx('b', '2026-11-05', 1000)],
      cats,
      [],
      50000,
      '2026-11-10',
    );
    expect(f.dailyAverageCents).toBe(100);
    expect(f.spentCents).toBe(6000);
    expect(f.forecastCents).toBe(50000 - 6000 - 2000);
  });

  it('ignores transactions of other months', () => {
    const f = forecastMonthEnd([tx('a', '2026-10-31', 9999)], cats, [], 1000, '2026-11-10');
    expect(f.spentCents).toBe(0);
    expect(f.forecastCents).toBe(1000);
  });

  it('is negative when the projection exceeds the budget', () => {
    const f = forecastMonthEnd([tx('a', '2026-11-01', 5000)], cats, [], 10000, '2026-11-02');
    expect(f.forecastCents).toBeLessThan(0);
  });

  it('is the budget minus spend on the last day', () => {
    const f = forecastMonthEnd([tx('a', '2026-11-30', 3000)], cats, [], 10000, '2026-11-30');
    expect(f.remainingDays).toBe(0);
    expect(f.forecastCents).toBe(7000);
  });

  it('keeps fixed-category spend out of the daily average but counts it as spent', () => {
    const rent = { ...tx('r', '2026-11-01', 100000), categoryId: 'rent' };
    const f = forecastMonthEnd([rent, tx('b', '2026-11-05', 1000)], cats, [], 500000, '2026-11-10');
    expect(f.dailyAverageCents).toBe(100);
    expect(f.spentCents).toBe(101000);
    expect(f.forecastCents).toBe(500000 - 101000 - 2000);
  });

  it('treats a transaction of an unknown category as variable', () => {
    const lost = { ...tx('x', '2026-11-05', 1000), categoryId: 'gone' };
    expect(forecastMonthEnd([lost], cats, [], 50000, '2026-11-10').dailyAverageCents).toBe(100);
  });
});

describe('forecast with a recurring item accepted from a proposal', () => {
  it('counts the accepted item in the month it is due', () => {
    const [proposal] = detectRecurring(
      ['2026-09-20', '2026-10-20', '2026-11-20'].map((date, i) => ({
        id: `n${i}`,
        amountCents: 1399,
        categoryId: 'rent',
        date,
        note: 'NETFLIX INTERNATIONAL B.V.',
        source: 'import' as const,
      })),
      [],
      [],
      '2026-12-08',
    );
    const accepted: RecurringItem = {
      id: 'r',
      name: proposal.name,
      amountCents: proposal.amountCents,
      categoryId: proposal.categoryId,
      interval: proposal.interval,
      dayOfMonth: proposal.dayOfMonth,
      nextDue: proposal.nextDue,
      paused: false,
    };
    expect(upcomingRecurring([accepted], '2026-12-08')).toBe(1399);
  });
});

describe('forecast with a split transaction', () => {
  it('keeps only the variable parts in the daily average but counts the whole amount as spent', () => {
    const split: Transaction = {
      ...tx('s', '2026-11-05', 10000),
      splits: [
        { categoryId: 'food', amountCents: 4000 },
        { categoryId: 'rent', amountCents: 6000 },
      ],
    };
    const f = forecastMonthEnd([split], cats, [], 100000, '2026-11-10');
    expect(f.spentCents).toBe(10000);
    expect(f.dailyAverageCents).toBe(400);
    expect(f.forecastCents).toBe(100000 - 10000 - 400 * 20);
  });
});

describe('upcomingRecurringDues', () => {
  it('lists each unbooked occurrence with its date', () => {
    expect(upcomingRecurringDues([item({})], '2026-11-10')).toEqual([
      { date: '2026-11-28', amountCents: 3000 },
    ]);
  });
});

describe('actualSpendCurve', () => {
  it('accumulates the spend per day up to the last day', () => {
    const curve = actualSpendCurve(
      [tx('a', '2026-11-02', 600), tx('b', '2026-11-02', 400), tx('c', '2026-11-04', 50)],
      '2026-11',
      5,
    );
    expect(curve).toEqual([0, 1000, 1000, 1050, 1050]);
  });

  it('ignores other months and days after the last day', () => {
    const curve = actualSpendCurve(
      [tx('a', '2026-10-31', 999), tx('b', '2026-11-09', 500)],
      '2026-11',
      3,
    );
    expect(curve).toEqual([0, 0, 0]);
  });

  it('starts every day at the base amount', () => {
    expect(actualSpendCurve([tx('a', '2026-11-02', 100)], '2026-11', 3, 5000)).toEqual([
      5000, 5100, 5100,
    ]);
  });
});

describe('expectedSpendCurve', () => {
  it('has one value per day and ends at the projected month total', () => {
    const transactions = [tx('a', '2026-11-02', 6000), tx('b', '2026-11-08', 4000)];
    const recurring = [item({})];
    const curve = expectedSpendCurve(transactions, cats, recurring, '2026-11-10');
    const projected = forecastMonthEnd(transactions, cats, recurring, 0, '2026-11-10');
    expect(curve).toHaveLength(30);
    expect(curve[29]).toBe(projected.projectedCents);
  });

  it('adds the recurring cost on its due day and the rest evenly', () => {
    const curve = expectedSpendCurve([], cats, [item({ amountCents: 3000 })], '2026-11-10');
    expect(curve[26]).toBe(0);
    expect(curve[27]).toBe(3000);
    expect(curve[29]).toBe(3000);
  });

  it('places booked recurring transactions on their booking day', () => {
    const booked = tx('r', '2026-11-03', 5000, 'recurring');
    const curve = expectedSpendCurve([booked], cats, [], '2026-11-10');
    expect(curve[1]).toBe(0);
    expect(curve[2]).toBe(5000);
    expect(curve[29]).toBe(5000);
  });

  it('never decreases without negative amounts and includes the base amount', () => {
    const curve = expectedSpendCurve([tx('a', '2026-11-02', 600)], cats, [], '2026-11-04', 1000);
    expect(curve[0]).toBeGreaterThanOrEqual(1000);
    for (let i = 1; i < curve.length; i++) expect(curve[i]).toBeGreaterThanOrEqual(curve[i - 1]);
  });
});

describe('dayWeight', () => {
  it('weighs Saturday and Sunday heavier than weekdays', () => {
    expect(dayWeight(2026, 11, 1)).toBe(WEEKEND_WEIGHT); // Sunday
    expect(dayWeight(2026, 11, 7)).toBe(WEEKEND_WEIGHT); // Saturday
    expect(dayWeight(2026, 11, 2)).toBe(1); // Monday
    expect(dayWeight(2026, 11, 6)).toBe(1); // Friday
  });
});

describe('weekday-weighted forecast', () => {
  it('projects a weekend-heavy past with a higher rate per weight unit', () => {
    // Day 1 is a Sunday (1.5 weight): 3000 spent there means 2000 per unit and 66000 for the rest of the 33 units.
    const f = forecastMonthEnd([tx('a', '2026-11-01', 3000)], cats, [], 100000, '2026-11-01');
    expect(f.forecastCents).toBe(100000 - 3000 - 2000 * 33);
  });

  it('projects the rest of the month by remaining weight, not by remaining days', () => {
    // 11.5 weight units up to Nov 10, 23 left: exactly twice the spend so far.
    const f = forecastMonthEnd([tx('a', '2026-11-05', 11500)], cats, [], 100000, '2026-11-10');
    expect(f.forecastCents).toBe(100000 - 11500 - 23000);
  });

  it('handles the first day of the month and a leap February', () => {
    expect(forecastMonthEnd([], cats, [], 1000, '2026-11-01').forecastCents).toBe(1000);
    const leap = forecastMonthEnd([tx('a', '2028-02-29', 500)], cats, [], 10000, '2028-02-29');
    expect(leap.remainingDays).toBe(0);
    expect(leap.forecastCents).toBe(9500);
  });
});

describe('expectedCumulative', () => {
  it('rises monotonically and reaches the target on the last day', () => {
    const line = expectedCumulative(30000, 2026, 11);
    expect(line).toHaveLength(30);
    expect(line[29]).toBe(30000);
    line.slice(1).forEach((value, i) => expect(value).toBeGreaterThanOrEqual(line[i]));
  });

  it('adds more on a weekend day than on the weekday before it', () => {
    const line = expectedCumulative(34500, 2026, 11);
    expect(line[0]).toBe(1500); // Sunday
    expect(line[1] - line[0]).toBe(1000); // Monday
  });

  it('has 29 points in a leap February', () => {
    expect(expectedCumulative(100, 2028, 2)).toHaveLength(29);
  });
});

describe('categoryDailyCumulative', () => {
  const rent = { ...tx('r', '2026-11-01', 100000), categoryId: 'rent' };

  it('accumulates per day and is null after today', () => {
    const line = categoryDailyCumulative(
      [tx('a', '2026-11-02', 300), tx('b', '2026-11-02', 200), tx('c', '2026-11-04', 100)],
      cats,
      null,
      '2026-11-05',
    );
    expect(line.slice(0, 6)).toEqual([0, 500, 500, 600, 600, null]);
    expect(line).toHaveLength(30);
  });

  it('leaves fixed categories out of the total but allows picking one', () => {
    const all = categoryDailyCumulative(
      [rent, tx('b', '2026-11-02', 100)],
      cats,
      null,
      '2026-11-03',
    );
    expect(all[2]).toBe(100);
    const rentOnly = categoryDailyCumulative(
      [rent, tx('b', '2026-11-02', 100)],
      cats,
      'rent',
      '2026-11-03',
    );
    expect(rentOnly[2]).toBe(100000);
  });

  it('skips booked recurring items and other months', () => {
    const line = categoryDailyCumulative(
      [tx('a', '2026-11-02', 300, 'recurring'), tx('b', '2026-10-30', 900)],
      cats,
      null,
      '2026-11-03',
    );
    expect(line[2]).toBe(0);
  });

  it('counts only the matching part of a split', () => {
    const split: Transaction = {
      ...tx('s', '2026-11-02', 1000),
      splits: [
        { categoryId: 'food', amountCents: 400 },
        { categoryId: 'rent', amountCents: 600 },
      ],
    };
    expect(categoryDailyCumulative([split], cats, 'food', '2026-11-03')[2]).toBe(400);
  });
});

describe('categoryForecastChart', () => {
  it('aims the expected line at the limit when one is set', () => {
    const limited = [{ ...cats[0], monthlyLimitCents: 30000 }, cats[1]];
    const chart = categoryForecastChart(
      [tx('a', '2026-11-02', 100)],
      limited,
      'food',
      '2026-11-05',
    );
    expect(chart.hasLimit).toBe(true);
    expect(chart.expected[29]).toBe(30000);
  });

  it('projects the month-end spend without a limit', () => {
    // 11.5 weight units so far, 34.5 in the month: three times the spend so far.
    const chart = categoryForecastChart([tx('a', '2026-11-05', 1000)], cats, null, '2026-11-10');
    expect(chart.hasLimit).toBe(false);
    expect(chart.targetCents).toBe(3000);
    expect(chart.expected[29]).toBe(3000);
  });
});

describe('forecastMonthEnd edge cases', () => {
  it('projects no variable spend when none was booked', () => {
    const f = forecastMonthEnd(
      [tx('a', '2026-11-03', 5000, 'recurring')],
      cats,
      [],
      20000,
      '2026-11-10',
    );
    expect(f.dailyAverageCents).toBe(0);
    expect(f.forecastCents).toBe(20000 - 5000);
  });

  it('reads on the 1st (a Sunday) from that single day', () => {
    const f = forecastMonthEnd([tx('a', '2026-11-01', 1500)], cats, [], 100000, '2026-11-01');
    expect(f.remainingDays).toBe(29);
    expect(f.forecastCents).toBe(100000 - 1500 - 1000 * 33);
  });

  it('has no remaining days on the last day of a 31-day month', () => {
    const f = forecastMonthEnd([tx('a', '2026-12-31', 700)], cats, [], 5000, '2026-12-31');
    expect(f.remainingDays).toBe(0);
    expect(f.forecastCents).toBe(4300);
  });

  it('uses 28 days in a common February', () => {
    // Feb 2027 starts on a Monday and has 28 days: days 1-14 hold two weekends, so 16 of 32 weight units are left, equal to the 16 so far.
    const f = forecastMonthEnd([tx('a', '2027-02-14', 1600)], cats, [], 10000, '2027-02-14');
    expect(f.remainingDays).toBe(14);
    expect(f.forecastCents).toBe(10000 - 1600 - 1600);
  });

  it('counts a weekend today at its heavier weight', () => {
    // Saturday 2026-11-07: Sunday 1st, five weekdays and today weigh 8; 26.5 of 34.5 are left.
    const f = forecastMonthEnd([tx('a', '2026-11-07', 8000)], cats, [], 100000, '2026-11-07');
    expect(f.forecastCents).toBe(100000 - 8000 - 26500);
  });
});

describe('budgetSpendCurve', () => {
  it('starts at the fixed costs on day 1 and ends at the budget', () => {
    const curve = budgetSpendCurve(100000, 60000, 2026, 11);
    expect(curve).toHaveLength(30);
    expect(curve[0]).toBe(60000);
    expect(curve[29]).toBe(100000);
  });

  it('counts the base amount (pocket money) into the start and keeps the end at the budget', () => {
    const curve = budgetSpendCurve(100000, 60000, 2026, 11, 5000);
    expect(curve[0]).toBe(65000);
    expect(curve[29]).toBe(100000);
  });

  it('never decreases', () => {
    const curve = budgetSpendCurve(100000, 60000, 2026, 11);
    for (let i = 1; i < curve.length; i++) expect(curve[i]).toBeGreaterThanOrEqual(curve[i - 1]);
  });

  it('stays flat at the fixed costs when the budget is lower', () => {
    const curve = budgetSpendCurve(50000, 60000, 2026, 11);
    expect(new Set(curve)).toEqual(new Set([60000]));
  });
});

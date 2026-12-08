import { Category, RecurringItem, Transaction } from './model';
import { detectRecurring } from './recurring-detect';
import { forecastMonthEnd, upcomingRecurring } from './forecast';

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

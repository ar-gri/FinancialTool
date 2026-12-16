import { Category, StoreData, Transaction } from '../data/model';
import { emptyData } from '../data/store';
import { addDays, daysInMonthOf, weekdayIndex } from './days';
import { currentStreak, keptDays, longestStreak, weekIndicator } from './streak';

const days = (...dates: string[]) => new Set<string>(dates);

describe('days', () => {
  it('adds days across month, year and leap-day boundaries', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('numbers weekdays from Monday', () => {
    expect(weekdayIndex('2026-11-23')).toBe(0);
    expect(weekdayIndex('2026-11-29')).toBe(6);
  });

  it('knows month lengths', () => {
    expect(daysInMonthOf('2026-11-05')).toBe(30);
    expect(daysInMonthOf('2028-02-05')).toBe(29);
  });
});

describe('currentStreak', () => {
  it('is 0 without logs', () => {
    expect(currentStreak(days(), '2026-11-26')).toBe(0);
  });

  it('counts consecutive days ending today', () => {
    expect(currentStreak(days('2026-11-24', '2026-11-25', '2026-11-26'), '2026-11-26')).toBe(3);
  });

  it('keeps the streak alive when only today is missing', () => {
    expect(currentStreak(days('2026-11-24', '2026-11-25'), '2026-11-26')).toBe(2);
  });

  it('breaks after a missed day', () => {
    expect(currentStreak(days('2026-11-23', '2026-11-24'), '2026-11-26')).toBe(0);
  });

  it('counts several expenses on one day once and crosses year ends', () => {
    expect(currentStreak(days('2025-12-31', '2025-12-31', '2026-01-01'), '2026-01-01')).toBe(2);
  });

  it('ignores gaps before the streak', () => {
    expect(currentStreak(days('2026-11-20', '2026-11-25', '2026-11-26'), '2026-11-26')).toBe(2);
  });
});

describe('longestStreak', () => {
  it('finds the longest run', () => {
    expect(longestStreak(days())).toBe(0);
    expect(longestStreak(days('2026-11-01', '2026-11-03', '2026-11-04', '2026-11-05'))).toBe(3);
  });
});

describe('longestStreak across boundaries', () => {
  it('runs over a year end and the DST change days', () => {
    expect(longestStreak(days('2025-12-30', '2025-12-31', '2026-01-01'))).toBe(3);
    expect(longestStreak(days('2026-03-28', '2026-03-29', '2026-03-30'))).toBe(3);
    expect(longestStreak(days('2026-10-24', '2026-10-25', '2026-10-26'))).toBe(3);
  });
});

describe('weekIndicator', () => {
  it('runs Monday to Sunday and marks kept days, today and future days', () => {
    const week = weekIndicator(days('2026-11-23', '2026-11-25', '2026-11-22'), '2026-11-25');
    expect(week.map((d) => d.label)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(week[0].date).toBe('2026-11-23');
    expect(week.map((d) => d.kept)).toEqual([true, false, true, false, false, false, false]);
    expect(week[2].isToday).toBe(true);
    expect(week.map((d) => d.isFuture)).toEqual([false, false, false, true, true, true, true]);
  });

  it('puts a Sunday at the end of its own week', () => {
    const week = weekIndicator(days(), '2026-11-29');
    expect(week[0].date).toBe('2026-11-23');
    expect(week[6].isToday).toBe(true);
  });
});

describe('keptDays', () => {
  let n = 0;
  const cat = (id: string, limit: number | null, over: Partial<Category> = {}): Category => ({
    id,
    name: id,
    icon: 'x',
    color: '#fff',
    monthlyLimitCents: limit,
    ...over,
  });
  const tx = (date: string, amountCents: number, categoryId = 'food', over = {}): Transaction => ({
    id: String(n++),
    amountCents,
    categoryId,
    date,
    note: '',
    source: 'import',
    ...over,
  });
  // 3000 € of variable limits in a 30-day month: 100 € a day.
  const data = (transactions: Transaction[], categories = [cat('food', 300000)]): StoreData => ({
    ...emptyData(),
    categories,
    transactions,
  });
  const kept = (d: StoreData, today = '2026-11-10') => [...keptDays(d, today)].sort();

  it('is empty without bookings', () => {
    expect(kept(data([]))).toEqual([]);
  });

  it('counts days without any booking, from the first booking on', () => {
    const d = data([tx('2026-11-07', 5000), tx('2026-11-09', 5000)]);
    expect(kept(d, '2026-11-12')).toEqual(['2026-11-07', '2026-11-08', '2026-11-09']);
  });

  it('does not count days after the last booking, so an idle app earns no streak', () => {
    expect(kept(data([tx('2026-11-07', 5000)]), '2026-11-20')).toEqual(['2026-11-07']);
  });

  it('leaves recurring bookings out of the daily spend', () => {
    const lump = tx('2026-11-01', 900000, 'food', { source: 'recurring' });
    expect(kept(data([lump, tx('2026-11-02', 100)]), '2026-11-03')).toEqual(['2026-11-02']);
  });

  it('does not count today or days over the daily pace', () => {
    const d = data([tx('2026-11-07', 10000), tx('2026-11-08', 10001), tx('2026-11-09', 100)]);
    expect(kept(d, '2026-11-10')).toEqual(['2026-11-07', '2026-11-09']);
  });

  it('adds up the bookings of a day and counts split expenses by their parts', () => {
    const categories = [cat('food', 300000), cat('fun', null)];
    const split = tx('2026-11-07', 20000, 'fun', {
      splits: [
        { categoryId: 'fun', amountCents: 15000 },
        { categoryId: 'food', amountCents: 5000 },
      ],
    });
    expect(kept(data([split], categories), '2026-11-08')).toEqual(['2026-11-07']);
    const two = [tx('2026-11-07', 6000), tx('2026-11-07', 4001)];
    expect(kept(data(two), '2026-11-08')).toEqual([]);
  });

  it('ignores fixed costs, paused categories and categories without a limit', () => {
    const categories = [
      cat('food', 300000),
      cat('rent', 100000, { variable: false }),
      cat('fun', 50000, { paused: true }),
      cat('misc', null),
    ];
    const d = data(
      [
        tx('2026-11-07', 900000, 'rent'),
        tx('2026-11-07', 900000, 'fun'),
        tx('2026-11-07', 900000, 'misc'),
      ],
      categories,
    );
    expect(kept(d, '2026-11-08')).toEqual(['2026-11-07']);
  });

  it('counts nothing in a month without a variable limit', () => {
    expect(kept(data([tx('2026-11-07', 100)], [cat('food', null)]), '2026-11-10')).toEqual([]);
  });

  it('is not extended by a booking on its own', () => {
    // Many bookings on a day that stay below the pace do not matter; only the pace does.
    const days = ['2026-11-01', '2026-11-02', '2026-11-03'].map((date) => tx(date, 100));
    expect(kept(data(days), '2026-11-04')).toHaveLength(3);
  });
});

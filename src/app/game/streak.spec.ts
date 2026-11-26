import { Transaction } from '../data/model';
import { addDays, daysInMonthOf, weekdayIndex } from './days';
import { currentStreak, loggedDays, longestStreak, weekIndicator } from './streak';

const tx = (date: string): Transaction => ({
  id: date,
  amountCents: 100,
  categoryId: 'x',
  date,
  note: '',
  source: 'manual',
});
const days = (...dates: string[]) => loggedDays(dates.map(tx));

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
  it('runs Monday to Sunday and marks logged days, today and future days', () => {
    const week = weekIndicator(days('2026-11-23', '2026-11-25', '2026-11-22'), '2026-11-25');
    expect(week.map((d) => d.label)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(week[0].date).toBe('2026-11-23');
    expect(week.map((d) => d.logged)).toEqual([true, false, true, false, false, false, false]);
    expect(week[2].isToday).toBe(true);
    expect(week.map((d) => d.isFuture)).toEqual([false, false, false, true, true, true, true]);
  });

  it('puts a Sunday at the end of its own week', () => {
    const week = weekIndicator(days(), '2026-11-29');
    expect(week[0].date).toBe('2026-11-23');
    expect(week[6].isToday).toBe(true);
  });
});

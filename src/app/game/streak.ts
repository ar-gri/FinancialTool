import { IsoDate, Transaction } from '../data/model';
import { addDays, weekdayIndex } from './days';

/** The days on which at least one expense was logged. */
export function loggedDays(transactions: readonly Transaction[]): Set<IsoDate> {
  return new Set(transactions.map((t) => t.date));
}

/**
 * Consecutive logged days ending today. A day without a log yet does not break the streak:
 * if only today is missing, the streak counts back from yesterday.
 */
export function currentStreak(days: ReadonlySet<IsoDate>, today: IsoDate): number {
  let day = days.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (days.has(day)) {
    count++;
    day = addDays(day, -1);
  }
  return count;
}

/** The longest run of consecutive logged days in the whole history. */
export function longestStreak(days: ReadonlySet<IsoDate>): number {
  let longest = 0;
  for (const day of days) {
    if (days.has(addDays(day, -1))) continue;
    let length = 1;
    while (days.has(addDays(day, length))) length++;
    longest = Math.max(longest, length);
  }
  return longest;
}

export interface WeekDay {
  date: IsoDate;
  label: string;
  logged: boolean;
  isToday: boolean;
  isFuture: boolean;
}

const LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The Monday-to-Sunday week containing `today`. */
export function weekIndicator(days: ReadonlySet<IsoDate>, today: IsoDate): WeekDay[] {
  const monday = addDays(today, -weekdayIndex(today));
  return LABELS.map((label, i) => {
    const date = addDays(monday, i);
    return { date, label, logged: days.has(date), isToday: date === today, isFuture: date > today };
  });
}

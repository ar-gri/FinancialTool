import { IsoDate, StoreData } from '../data/model';
import { partsOf } from '../data/split';
import { addDays, daysInMonthOf, weekdayIndex } from './days';
import { countedCategories } from './boss';

/**
 * The finished days (before `today`) on which the variable spending stayed within the daily pace,
 * the variable limits of the month divided by its days. A day without any booking counts, since
 * nothing was spent. Recurring bookings are left out of the spend: they are not decided on the
 * day. Days before the first booking, days after the last booking (so an idle app earns no
 * streak) and days in a month without a variable limit do not count. Late bank bookings are
 * simply spent money, so the days are always recomputed from the data.
 */
export function keptDays(data: StoreData, today: IsoDate): Set<IsoDate> {
  const cached = cache;
  if (
    cached &&
    cached.transactions === data.transactions &&
    cached.categories === data.categories &&
    cached.today === today
  ) {
    return cached.days;
  }
  const days = computeKeptDays(data, today);
  cache = { transactions: data.transactions, categories: data.categories, today, days };
  return days;
}

let cache: {
  transactions: StoreData['transactions'];
  categories: StoreData['categories'];
  today: IsoDate;
  days: Set<IsoDate>;
} | null = null;

function computeKeptDays(data: StoreData, today: IsoDate): Set<IsoDate> {
  const kept = new Set<IsoDate>();
  const booked = data.transactions.filter((t) => t.source !== 'recurring');
  if (booked.length === 0) return kept;
  const first = booked.reduce((min, t) => (t.date < min ? t.date : min), today);
  const last = booked.reduce((max, t) => (t.date > max ? t.date : max), first);

  const limitsByMonth = new Map<string, Map<string, number>>();
  const spentByDay = new Map<IsoDate, number>();
  const limitsOf = (month: string) => {
    let limits = limitsByMonth.get(month);
    if (!limits) limitsByMonth.set(month, (limits = countedCategories(data.categories, month)));
    return limits;
  };
  for (const t of booked) {
    if (t.date >= today) continue;
    const limits = limitsOf(t.date.slice(0, 7));
    for (const part of partsOf(t)) {
      if (limits.has(part.categoryId)) {
        spentByDay.set(t.date, (spentByDay.get(t.date) ?? 0) + part.amountCents);
      }
    }
  }

  for (let day = first; day < today && day <= last; day = addDays(day, 1)) {
    let total = 0;
    for (const limit of limitsOf(day.slice(0, 7)).values()) total += limit;
    if (total <= 0) continue;
    if ((spentByDay.get(day) ?? 0) * daysInMonthOf(day) <= total) kept.add(day);
  }
  return kept;
}

/**
 * Consecutive days in `days` ending today. A day that is missing today does not break the streak:
 * the count then starts from yesterday. (`keptDays` only holds finished days, so today is never in it.)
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

/** The first day of the streak `currentStreak` counts, or `null` when there is none. */
export function currentStreakStart(days: ReadonlySet<IsoDate>, today: IsoDate): IsoDate | null {
  const count = currentStreak(days, today);
  if (count === 0) return null;
  const last = days.has(today) ? today : addDays(today, -1);
  return addDays(last, -(count - 1));
}

/** The longest run of consecutive days in `days`. */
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
  /** The day was kept: variable spending within the daily pace. */
  kept: boolean;
  isToday: boolean;
  isFuture: boolean;
}

const LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The Monday-to-Sunday week containing `today`. */
export function weekIndicator(days: ReadonlySet<IsoDate>, today: IsoDate): WeekDay[] {
  const monday = addDays(today, -weekdayIndex(today));
  return LABELS.map((label, i) => {
    const date = addDays(monday, i);
    return { date, label, kept: days.has(date), isToday: date === today, isFuture: date > today };
  });
}

import { Cents, IsoDate, RecurringItem } from './model';
import type { I18n } from '../i18n/i18n';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const MAX_EVERY_MONTHS = 24;

/** Earliest accepted due date year; bounds how many missed bookings one start can create. */
export const MIN_DUE_YEAR = 2000;

/** Whether `date` is a real calendar day `YYYY-MM-DD` in 2000 to 9999. */
export function isValidDueDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const { year, month, day } = parseIsoDate(date);
  return (
    year >= MIN_DUE_YEAR && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month)
  );
}

/** Months between two bookings. */
export function intervalMonths(item: Pick<RecurringItem, 'interval' | 'everyMonths'>): number {
  switch (item.interval) {
    case 'monthly':
      return 1;
    case 'quarterly':
      return 3;
    case 'yearly':
      return 12;
    case 'months':
      return item.everyMonths && item.everyMonths >= 2 ? item.everyMonths : 1;
  }
}

export function parseIsoDate(date: IsoDate): { year: number; month: number; day: number } {
  const [year, month, day] = date.split('-').map(Number);
  return { year, month, day };
}

export function formatIsoDate(year: number, month: number, day: number): IsoDate {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** The date `months` after `date`, on `dayOfMonth` or the last day of a shorter month. */
export function addMonthsClamped(date: IsoDate, months: number, dayOfMonth: number): IsoDate {
  const { year, month } = parseIsoDate(date);
  const index = year * 12 + (month - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return formatIsoDate(y, m, Math.min(dayOfMonth, daysInMonth(y, m)));
}

/** The due date after `due`. */
export function nextOccurrence(item: RecurringItem, due: IsoDate): IsoDate {
  return addMonthsClamped(due, intervalMonths(item), item.dayOfMonth);
}

/** The first due date on or after `today`, following the item's schedule from `nextDue`. */
export function firstDueFrom(item: RecurringItem, today: IsoDate): IsoDate {
  let due = item.nextDue;
  while (due < today) due = nextOccurrence(item, due);
  return due;
}

/** Due dates from `item.nextDue` up to and including `today`; empty for paused items. */
export function dueDates(item: RecurringItem, today: IsoDate): IsoDate[] {
  if (item.paused) return [];
  const dates: IsoDate[] = [];
  for (let due = item.nextDue; due <= today; due = nextOccurrence(item, due)) dates.push(due);
  return dates;
}

function ordinal(n: number): string {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

/** `1st of every month`, `every 3 months · 9 Dec`, `yearly · 3 Mar`. */
export function scheduleText(item: RecurringItem, i18n?: Pick<I18n, 't' | 'locale'>): string {
  const months = intervalMonths(item);
  if (i18n) return translatedScheduleText(item, months, i18n);
  if (months === 1) return `${ordinal(item.dayOfMonth)} of every month`;
  const { month } = parseIsoDate(item.nextDue);
  const when = `${item.dayOfMonth} ${MONTH_NAMES[month - 1]}`;
  return months === 12 ? `yearly · ${when}` : `every ${months} months · ${when}`;
}

function translatedScheduleText(
  item: RecurringItem,
  months: number,
  i18n: Pick<I18n, 't' | 'locale'>,
): string {
  if (months === 1) {
    return i18n.t('recurring.scheduleMonthly', {
      day: item.dayOfMonth,
      ordinal: ordinal(item.dayOfMonth),
    });
  }
  const { month } = parseIsoDate(item.nextDue);
  const monthName = new Date(2000, month - 1, 1).toLocaleDateString(i18n.locale(), {
    month: 'short',
  });
  const when = i18n.t('recurring.dayMonth', { day: item.dayOfMonth, month: monthName });
  return i18n.t(months === 12 ? 'recurring.scheduleYearly' : 'recurring.scheduleMonths', {
    months,
    when,
  });
}

/** Sum of all active items per month; longer cycles count as their monthly share. */
export function monthlyTotal(items: readonly RecurringItem[]): Cents {
  const sum = items
    .filter((i) => !i.paused)
    .reduce((acc, i) => acc + i.amountCents / intervalMonths(i), 0);
  return Math.round(sum);
}

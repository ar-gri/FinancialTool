import { MonthKey } from './model';

/** `YYYY-MM` of the local calendar month containing `now`. */
export function monthKeyOf(now: Date): MonthKey {
  return formatMonthKey(now.getFullYear(), now.getMonth() + 1);
}

export function formatMonthKey(year: number, month: number): MonthKey {
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** Splits a `YYYY-MM` key into the year and the month (1 to 12). */
export function parseMonthKey(key: MonthKey): { year: number; month: number } {
  const [year, month] = key.split('-').map(Number);
  return { year, month };
}

/** The month `delta` months after `key`; negative values go back and years roll over. */
export function addMonths(key: MonthKey, delta: number): MonthKey {
  const { year, month } = parseMonthKey(key);
  const index = year * 12 + (month - 1) + delta;
  return formatMonthKey(Math.floor(index / 12), (index % 12) + 1);
}

import { IsoDate } from '../data/model';

const DAY_MS = 86_400_000;

function toUtc(date: IsoDate): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** `YYYY-MM-DD` of the local calendar day of `now`. */
export function isoDay(now: Date): IsoDate {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** The day `delta` days after `date`. Works on calendar days, so daylight saving cannot shift it. */
export function addDays(date: IsoDate, delta: number): IsoDate {
  return new Date(toUtc(date) + delta * DAY_MS).toISOString().slice(0, 10);
}

/** Weekday with Monday as 0 and Sunday as 6. */
export function weekdayIndex(date: IsoDate): number {
  return (new Date(toUtc(date)).getUTCDay() + 6) % 7;
}

export function daysInMonthOf(date: IsoDate): number {
  const [y, m] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

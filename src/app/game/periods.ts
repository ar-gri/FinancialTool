import { IsoDate } from '../data/model';
import { addMonths } from '../data/month';
import { settleDate } from './boss';
import { addDays, daysInMonthOf, weekdayIndex } from './days';

/** How often a quest renews: `once` quests are paid once, ever. */
export type QuestPeriodKind = 'once' | 'weekly' | 'monthly';

/** Bank bookings often arrive this many days late, so a day or week is judged only after that. */
export const BOOKING_DELAY_DAYS = 3;

/**
 * The first day a renewing period may start on to be paid. Earlier periods were played under the
 * old rules, so existing users get no windfall for history (as with `RESULT_XP_FROM`).
 */
export const RENEWING_FROM: IsoDate = '2026-12-01';

export interface QuestPeriod {
  /** `2026-W51` for a week, `2026-11` for a month. */
  key: string;
  start: IsoDate;
  /** The last day of the period. */
  end: IsoDate;
}

function dayOfYear(date: IsoDate): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86_400_000) + 1;
}

/** ISO week key (`2026-W51`) of the Monday-to-Sunday week containing `date`. */
export function weekKey(date: IsoDate): string {
  const thursday = addDays(date, 3 - weekdayIndex(date));
  const week = Math.floor((dayOfYear(thursday) - 1) / 7) + 1;
  return `${thursday.slice(0, 4)}-W${String(week).padStart(2, '0')}`;
}

function weekOf(date: IsoDate): QuestPeriod {
  const start = addDays(date, -weekdayIndex(date));
  return { key: weekKey(start), start, end: addDays(start, 6) };
}

function monthOfPeriod(month: string): QuestPeriod {
  const start = `${month}-01`;
  return { key: month, start, end: `${month}-${String(daysInMonthOf(start)).padStart(2, '0')}` };
}

/** The period of `kind` that contains `today`; `null` for `once`. */
export function currentPeriod(kind: QuestPeriodKind, today: IsoDate): QuestPeriod | null {
  if (kind === 'weekly') return weekOf(today);
  if (kind === 'monthly') return monthOfPeriod(today.slice(0, 7));
  return null;
}

/** The day from which a finished period is judged: late bank bookings could have arrived by then. */
export function judgeDate(kind: QuestPeriodKind, period: QuestPeriod): IsoDate {
  return kind === 'monthly' ? settleDate(period.key) : addDays(period.end, BOOKING_DELAY_DAYS);
}

/**
 * The latest period of `kind` that is judged by `today` (a week from the Wednesday after it, a
 * month from the boss settle day), or `null` for `once` and before `RENEWING_FROM`.
 */
export function judgedPeriod(kind: QuestPeriodKind, today: IsoDate): QuestPeriod | null {
  let period: QuestPeriod;
  if (kind === 'weekly') {
    // The week before the one that holds the day after the day `BOOKING_DELAY_DAYS` ago: the
    // week is judged once its Sunday is that many days past.
    const probe = addDays(today, -BOOKING_DELAY_DAYS);
    period = weekOf(addDays(weekOf(addDays(probe, 1)).start, -7));
  } else if (kind === 'monthly') {
    period = monthOfPeriod(addMonths(today.slice(0, 7), -1));
    if (today < judgeDate(kind, period)) period = monthOfPeriod(addMonths(period.key, -1));
  } else {
    return null;
  }
  return period.start >= RENEWING_FROM ? period : null;
}

/** Whole days from `today` to the end of its period; 0 on the last day. */
export function daysLeftInPeriod(period: QuestPeriod, today: IsoDate): number {
  return Math.round(
    (Date.parse(`${period.end}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
}

/** The entry in `completedQuests` of a renewing quest for one period. */
export function completionKey(questId: string, period: QuestPeriod): string {
  return `${questId}:${period.key}`;
}

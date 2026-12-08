import { Cents, IsoDate, RecurrenceInterval, RecurringItem, Transaction } from './model';
import { addMonthsClamped, firstDueFrom, intervalMonths, parseIsoDate } from './recurrence';

/** Largest share an amount may differ from the group's median amount. */
export const AMOUNT_TOLERANCE = 0.1;

/** Largest number of days a booking may lie from the expected day (weekends and bank holidays shift it). */
export const DAY_TOLERANCE = 4;

/** Bookings needed before a series counts as a pattern; a year is long enough to show with two. */
const MIN_OCCURRENCES: Record<DetectedInterval, number> = { monthly: 3, quarterly: 3, yearly: 2 };

/** A pattern whose next booking is overdue by more than this many days has probably ended. */
const STALE_DAYS = 10;

type DetectedInterval = Extract<RecurrenceInterval, 'monthly' | 'quarterly' | 'yearly'>;

const MONTHS: Record<DetectedInterval, number> = { monthly: 1, quarterly: 3, yearly: 12 };

export interface RecurringProposal {
  /** Normalized payee; identifies the proposal when it is dismissed. */
  key: string;
  name: string;
  amountCents: Cents;
  categoryId: string;
  interval: DetectedInterval;
  /** Usual day of the month. */
  dayOfMonth: number;
  /** Next booking on or after today. */
  nextDue: IsoDate;
  /** Number of bookings the pattern rests on. */
  occurrences: number;
}

/** Payee in a form that survives changing reference numbers: lower case, words without digits. */
export function payeeKey(text: string): string {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !/\d/.test(word))
    .join(' ');
}

function monthIndex(date: IsoDate): number {
  const { year, month } = parseIsoDate(date);
  return year * 12 + month - 1;
}

function dayNumber(date: IsoDate): number {
  const { year, month, day } = parseIsoDate(date);
  return Math.round(Date.UTC(year, month - 1, day) / 86_400_000);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The interval in which every consecutive pair of bookings lies, or `null`. */
function intervalOf(dates: IsoDate[]): DetectedInterval | null {
  const gaps = dates.slice(1).map((d, i) => monthIndex(d) - monthIndex(dates[i]));
  const candidates = Object.keys(MONTHS) as DetectedInterval[];
  return candidates.find((c) => gaps.every((gap) => gap === MONTHS[c])) ?? null;
}

function detectGroup(group: Transaction[], today: IsoDate): Omit<RecurringProposal, 'key'> | null {
  const sorted = [...group].sort((a, b) => a.date.localeCompare(b.date));
  const dates = sorted.map((t) => t.date);
  const interval = intervalOf(dates);
  if (!interval || sorted.length < MIN_OCCURRENCES[interval]) return null;

  const amount = median(sorted.map((t) => t.amountCents));
  if (sorted.some((t) => Math.abs(t.amountCents - amount) > amount * AMOUNT_TOLERANCE)) return null;

  const day = Math.round(median(dates.map((d) => parseIsoDate(d).day)));
  const months = MONTHS[interval];
  const onSchedule = dates.every((date) => {
    const expected = addMonthsClamped(dates[0], monthIndex(date) - monthIndex(dates[0]), day);
    return Math.abs(dayNumber(date) - dayNumber(expected)) <= DAY_TOLERANCE;
  });
  if (!onSchedule) return null;

  const last = sorted[sorted.length - 1];
  const nextDue = addMonthsClamped(last.date, months, day);
  if (dayNumber(today) - dayNumber(nextDue) > STALE_DAYS) return null;
  const schedule: RecurringItem = {
    id: '',
    name: last.note,
    amountCents: last.amountCents,
    categoryId: last.categoryId,
    interval,
    dayOfMonth: day,
    nextDue,
    paused: false,
  };
  return {
    name: last.note,
    amountCents: last.amountCents,
    categoryId: last.categoryId,
    interval,
    dayOfMonth: day,
    nextDue: firstDueFrom(schedule, today),
    occurrences: sorted.length,
  };
}

/** Whether all words of the shorter name appear in the longer one, so `Netflix` matches `NETFLIX INTERNATIONAL B V`. */
function sharesWords(a: string, b: string): boolean {
  if (!a || !b) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  const words = new Set(long.split(' '));
  return short.split(' ').every((word) => words.has(word));
}

/** Whether `existing` already covers a detected pattern, so proposing it would duplicate it. */
function covers(
  existing: RecurringItem,
  key: string,
  proposal: Omit<RecurringProposal, 'key'>,
): boolean {
  const name = payeeKey(existing.name);
  if (sharesWords(name, key)) return true;
  const sameAmount =
    Math.abs(existing.amountCents - proposal.amountCents) <=
    proposal.amountCents * AMOUNT_TOLERANCE;
  return (
    sameAmount &&
    intervalMonths(existing) === MONTHS[proposal.interval] &&
    Math.abs(existing.dayOfMonth - parseIsoDate(proposal.nextDue).day) <= DAY_TOLERANCE
  );
}

/**
 * Finds payees booked at a regular monthly, quarterly or yearly interval with a similar amount.
 * Bookings made by a recurring item are ignored, as are payees the user dismissed and patterns an
 * existing recurring item already covers. Two bookings of one payee in a month rule the payee out
 * (a weekly shop is not a subscription).
 */
export function detectRecurring(
  transactions: readonly Transaction[],
  recurring: readonly RecurringItem[],
  dismissed: readonly string[],
  today: IsoDate,
): RecurringProposal[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (t.source === 'recurring' || t.amountCents <= 0) continue;
    const key = payeeKey(t.note);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const skip = new Set(dismissed);
  const proposals: RecurringProposal[] = [];
  for (const [key, group] of groups) {
    if (skip.has(key)) continue;
    const found = detectGroup(group, today);
    if (!found || recurring.some((r) => covers(r, key, found))) continue;
    proposals.push({ key, ...found });
  }
  return proposals.sort((a, b) => a.nextDue.localeCompare(b.nextDue) || a.key.localeCompare(b.key));
}

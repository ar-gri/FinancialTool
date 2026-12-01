import { Cents, IsoDate, RecurringItem, Transaction } from './model';
import { daysInMonth, formatIsoDate, nextOccurrence, parseIsoDate } from './recurrence';
import { monthOf } from './selectors';

export interface MonthForecast {
  /** Everything booked so far this month. */
  spentCents: Cents;
  /** Non-recurring spend per elapsed day, including today. */
  dailyAverageCents: Cents;
  remainingDays: number;
  /** Active recurring items due in the rest of the month that are not booked yet. */
  upcomingRecurringCents: Cents;
  /** Budget minus the projected month spend; negative when the month is projected to overshoot. */
  forecastCents: Cents;
}

/** Sum of the recurring occurrences from `nextDue` that fall in the month of `today` and are not booked yet. */
export function upcomingRecurring(items: readonly RecurringItem[], today: IsoDate): Cents {
  const { year, month } = parseIsoDate(today);
  const first = formatIsoDate(year, month, 1);
  const last = formatIsoDate(year, month, daysInMonth(year, month));
  let sum = 0;
  for (const item of items) {
    if (item.paused) continue;
    for (let due = item.nextDue; due <= last; due = nextOccurrence(item, due)) {
      if (due >= first) sum += item.amountCents;
    }
  }
  return sum;
}

/**
 * Projects the month-end balance: the budget minus what is booked, minus the recurring costs still
 * due, minus the average daily variable spend carried over the remaining days.
 */
export function forecastMonthEnd(
  transactions: readonly Transaction[],
  recurring: readonly RecurringItem[],
  budgetCents: Cents,
  today: IsoDate,
): MonthForecast {
  const key = monthOf(today);
  const { year, month, day } = parseIsoDate(today);
  const inMonth = transactions.filter((t) => monthOf(t.date) === key);
  const spentCents = inMonth.reduce((sum, t) => sum + t.amountCents, 0);
  const variableCents = inMonth
    .filter((t) => t.source !== 'recurring')
    .reduce((sum, t) => sum + t.amountCents, 0);
  const remainingDays = daysInMonth(year, month) - day;
  const dailyAverageCents = Math.round(variableCents / day);
  const upcomingRecurringCents = upcomingRecurring(recurring, today);
  const projectedCents = spentCents + upcomingRecurringCents + dailyAverageCents * remainingDays;
  return {
    spentCents,
    dailyAverageCents,
    remainingDays,
    upcomingRecurringCents,
    forecastCents: budgetCents - projectedCents,
  };
}

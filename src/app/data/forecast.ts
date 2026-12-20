import { Category, Cents, IsoDate, MonthKey, RecurringItem, Transaction } from './model';
import { daysInMonth, formatIsoDate, nextOccurrence, parseIsoDate } from './recurrence';
import { isVariableCategory, monthOf } from './selectors';
import { partsOf } from './split';

export interface MonthForecast {
  /** Everything booked so far this month. */
  spentCents: Cents;
  /** Variable-category spend that is not a recurring booking, per elapsed day, including today. */
  dailyAverageCents: Cents;
  remainingDays: number;
  /** Active recurring items due in the rest of the month that are not booked yet. */
  upcomingRecurringCents: Cents;
  /** What the month is projected to total: booked, plus recurring still due, plus the daily average carried on. */
  projectedCents: Cents;
  /** Budget minus the projected month spend; negative when the month is projected to overshoot. */
  forecastCents: Cents;
}

/** The recurring occurrences from `nextDue` that fall in the month of `today` and are not booked yet. */
export function upcomingRecurringDues(
  items: readonly RecurringItem[],
  today: IsoDate,
): { date: IsoDate; amountCents: Cents }[] {
  const { year, month } = parseIsoDate(today);
  const first = formatIsoDate(year, month, 1);
  const last = formatIsoDate(year, month, daysInMonth(year, month));
  const dues: { date: IsoDate; amountCents: Cents }[] = [];
  for (const item of items) {
    if (item.paused) continue;
    for (let due = item.nextDue; due <= last; due = nextOccurrence(item, due)) {
      if (due >= first) dues.push({ date: due, amountCents: item.amountCents });
    }
  }
  return dues;
}

/** Sum of the recurring occurrences from `nextDue` that fall in the month of `today` and are not booked yet. */
export function upcomingRecurring(items: readonly RecurringItem[], today: IsoDate): Cents {
  return upcomingRecurringDues(items, today).reduce((sum, d) => sum + d.amountCents, 0);
}

/**
 * Projects the month-end balance: the budget minus what is booked, minus the recurring costs still
 * due, minus the average daily variable spend carried over the remaining days. Only categories
 * marked variable feed the daily average, so a rent payment early in the month does not inflate it.
 */
export function forecastMonthEnd(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  recurring: readonly RecurringItem[],
  budgetCents: Cents,
  today: IsoDate,
): MonthForecast {
  const key = monthOf(today);
  const { year, month, day } = parseIsoDate(today);
  const inMonth = transactions.filter((t) => monthOf(t.date) === key);
  const spentCents = inMonth.reduce((sum, t) => sum + t.amountCents, 0);
  const fixedIds = new Set(categories.filter((c) => !isVariableCategory(c)).map((c) => c.id));
  const variableCents = inMonth
    .filter((t) => t.source !== 'recurring')
    .flatMap((t) => partsOf(t))
    .filter((p) => !fixedIds.has(p.categoryId))
    .reduce((sum, p) => sum + p.amountCents, 0);
  const remainingDays = daysInMonth(year, month) - day;
  const dailyAverageCents = Math.round(variableCents / day);
  const upcomingRecurringCents = upcomingRecurring(recurring, today);
  const projectedCents = spentCents + upcomingRecurringCents + dailyAverageCents * remainingDays;
  return {
    spentCents,
    dailyAverageCents,
    remainingDays,
    upcomingRecurringCents,
    projectedCents,
    forecastCents: budgetCents - projectedCents,
  };
}

/** Adds `amountCents` to the running total at day `day` (1-based) and every day after it. */
function addFromDay(curve: number[], day: number, amountCents: Cents): void {
  for (let i = Math.max(day, 1) - 1; i < curve.length; i++) curve[i] += amountCents;
}

/**
 * Cumulative spend per day of `month` (index 0 = day 1), from the first day up to `lastDay`.
 * `baseCents` is spend that has no date, such as pocket money, and counts from day 1.
 */
export function actualSpendCurve(
  transactions: readonly Transaction[],
  month: MonthKey,
  lastDay: number,
  baseCents: Cents = 0,
): Cents[] {
  const curve: Cents[] = Array.from({ length: lastDay }, () => baseCents);
  for (const t of transactions) {
    if (monthOf(t.date) !== month) continue;
    const { day } = parseIsoDate(t.date);
    if (day <= lastDay) addFromDay(curve, day, t.amountCents);
  }
  return curve;
}

/**
 * The expected cumulative spend for every day of the month of `today`, ending at the projected
 * month total. Recurring costs land on their due day (booked ones on their booking day); what
 * remains of the projection is spread evenly over the days. Kept deliberately simple: the model
 * is `forecastMonthEnd`, this only draws it day by day.
 */
export function expectedSpendCurve(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  recurring: readonly RecurringItem[],
  today: IsoDate,
  baseCents: Cents = 0,
): Cents[] {
  const { year, month } = parseIsoDate(today);
  const days = daysInMonth(year, month);
  const key = monthOf(today);
  const projected = forecastMonthEnd(transactions, categories, recurring, 0, today).projectedCents;

  const recurringCurve: Cents[] = Array.from({ length: days }, () => 0);
  const dues = [
    ...transactions
      .filter((t) => t.source === 'recurring' && monthOf(t.date) === key)
      .map((t) => ({ date: t.date, amountCents: t.amountCents })),
    ...upcomingRecurringDues(recurring, today),
  ];
  for (const due of dues) addFromDay(recurringCurve, parseIsoDate(due.date).day, due.amountCents);

  const variableTotal = projected - recurringCurve[days - 1];
  return recurringCurve.map(
    (recurringCents, i) =>
      baseCents + recurringCents + Math.round((variableTotal * (i + 1)) / days),
  );
}

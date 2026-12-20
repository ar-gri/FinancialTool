import { Category, Cents, IsoDate, MonthKey, RecurringItem, Transaction } from './model';
import { daysInMonth, formatIsoDate, nextOccurrence, parseIsoDate } from './recurrence';
import { isVariableCategory, limitInMonth, monthOf } from './selectors';
import { partsOf } from './split';

/** Spend on a weekend day relative to a weekday; people shop and eat out more on Saturday and Sunday. */
export const WEEKEND_WEIGHT = 1.5;
const WEEKDAY_WEIGHT = 1;
const SUNDAY = 0;
const SATURDAY = 6;

export interface MonthForecast {
  /** Everything booked so far this month. */
  spentCents: Cents;
  /** Plain average of the variable spend per elapsed day, including today. The projection itself weighs weekends heavier. */
  dailyAverageCents: Cents;
  remainingDays: number;
  /** Active recurring items due in the rest of the month that are not booked yet. */
  upcomingRecurringCents: Cents;
  /** What the month is projected to total: booked, plus recurring still due, plus the daily average carried on. */
  projectedCents: Cents;
  /** Budget minus the projected month spend; negative when the month is projected to overshoot. */
  forecastCents: Cents;
}

/** How much a day counts in the projection: weekend days weigh `WEEKEND_WEIGHT`, weekdays 1. */
export function dayWeight(year: number, month: number, day: number): number {
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === SUNDAY || weekday === SATURDAY ? WEEKEND_WEIGHT : WEEKDAY_WEIGHT;
}

/** Summed `dayWeight` of the days `from` to `to` (both included) of a month. */
function weightBetween(year: number, month: number, from: number, to: number): number {
  let sum = 0;
  for (let day = from; day <= to; day++) sum += dayWeight(year, month, day);
  return sum;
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
 * due, minus the variable spend carried over the remaining days. The spend per weight unit so far
 * is applied to the remaining days with their weekday/weekend weights, so a month that starts with
 * a weekend does not look cheaper than it is. Only categories marked variable feed the rate, so a
 * rent payment early in the month does not inflate it.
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
  const lastDay = daysInMonth(year, month);
  const remainingDays = lastDay - day;
  const dailyAverageCents = Math.round(variableCents / day);
  const upcomingRecurringCents = upcomingRecurring(recurring, today);
  const restVariableCents = Math.round(
    (variableCents * weightBetween(year, month, day + 1, lastDay)) /
      weightBetween(year, month, 1, day),
  );
  const projectedCents = spentCents + upcomingRecurringCents + restVariableCents;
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
 * remains of the projection is spread over the days by their weekday/weekend weights. Kept deliberately simple: the model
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

  // Weekend days weigh more, like in the projection itself, so the line rises as the forecast assumes.
  const variableTotal = projected - recurringCurve[days - 1];
  const totalWeight = weightBetween(year, month, 1, days);
  return recurringCurve.map(
    (recurringCents, i) =>
      baseCents +
      recurringCents +
      Math.round((variableTotal * weightBetween(year, month, 1, i + 1)) / totalWeight),
  );
}

/**
 * The expected cumulative spend for every day of a month when a budget is set: it starts on day 1 at
 * the fixed costs (paid at the start of the month, plus `baseCents` such as pocket money) and climbs
 * to `budgetCents` on the last day. The climb follows the weekday/weekend weights. A budget below the
 * fixed costs gives a flat line at the fixed costs.
 */
export function budgetSpendCurve(
  budgetCents: Cents,
  fixedCents: Cents,
  year: number,
  month: number,
  baseCents: Cents = 0,
): Cents[] {
  const lastDay = daysInMonth(year, month);
  const startCents = baseCents + fixedCents;
  const climbCents = Math.max(budgetCents - startCents, 0);
  // Day 1 is the start value, so only the days after it carry weight.
  const climbWeight = weightBetween(year, month, 2, lastDay);
  return Array.from(
    { length: lastDay },
    (_, i) =>
      startCents +
      (i === 0 ? 0 : Math.round((climbCents * weightBetween(year, month, 2, i + 1)) / climbWeight)),
  );
}

/** The variable-spend parts of `categoryId` (all variable categories when `null`), as day and cents. */
function variableParts(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  categoryId: string | null,
  monthKey: string,
): { day: number; amountCents: Cents }[] {
  const fixedIds = new Set(categories.filter((c) => !isVariableCategory(c)).map((c) => c.id));
  return transactions
    .filter((t) => monthOf(t.date) === monthKey && t.source !== 'recurring')
    .flatMap((t) =>
      partsOf(t)
        .filter((p) =>
          categoryId === null ? !fixedIds.has(p.categoryId) : p.categoryId === categoryId,
        )
        .map((p) => ({ day: parseIsoDate(t.date).day, amountCents: p.amountCents })),
    );
}

/**
 * Running variable spend at the end of each day of the month of `today` (index 0 is day 1), for one
 * category or, with `null`, all variable categories. Days after today are `null`, so a chart stops
 * the line there. Booked recurring items are left out, as in `forecastMonthEnd`.
 */
export function categoryDailyCumulative(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  categoryId: string | null,
  today: IsoDate,
): (Cents | null)[] {
  const { year, month, day: todayDay } = parseIsoDate(today);
  const perDay: Cents[] = new Array(daysInMonth(year, month)).fill(0);
  for (const part of variableParts(transactions, categories, categoryId, monthOf(today))) {
    perDay[part.day - 1] += part.amountCents;
  }
  let running = 0;
  return perDay.map((cents, index) => {
    if (index + 1 > todayDay) return null;
    running += cents;
    return running;
  });
}

/**
 * The spend that would be on track at the end of each day, rising with the weekday/weekend weights
 * and reaching `targetCents` on the last day of the month.
 */
export function expectedCumulative(targetCents: Cents, year: number, month: number): Cents[] {
  const lastDay = daysInMonth(year, month);
  const total = weightBetween(year, month, 1, lastDay);
  return Array.from({ length: lastDay }, (_, index) =>
    Math.round((targetCents * weightBetween(year, month, 1, index + 1)) / total),
  );
}

export interface CategoryForecastChart {
  /** Actual running spend per day; `null` after today. */
  actual: (Cents | null)[];
  /** Running spend that is on track for the month. */
  expected: Cents[];
  /** Month-end spend the expected line reaches: the limit when one is set, else the projection. */
  targetCents: Cents;
  /** Whether the target is a limit (otherwise it is projected from the pace so far). */
  hasLimit: boolean;
}

/**
 * Data for the forecast chart of one variable category, or of all variable ones with `null`. The
 * expected line aims at the limit (the sum of the limits for all) and, without any limit, at the
 * month-end spend projected from the pace so far.
 */
export function categoryForecastChart(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  categoryId: string | null,
  today: IsoDate,
): CategoryForecastChart {
  const { year, month, day } = parseIsoDate(today);
  const actual = categoryDailyCumulative(transactions, categories, categoryId, today);
  const chosen = categories.filter((c) =>
    categoryId === null ? isVariableCategory(c) : c.id === categoryId,
  );
  const limitCents = chosen.reduce((sum, c) => sum + (limitInMonth(c, monthOf(today)) ?? 0), 0);
  // Without a category pick this is the sum of the variable limits; pocket money is not part of it.
  const hasLimit = limitCents > 0;
  const spentCents = actual[day - 1] ?? 0;
  const projectedCents = Math.round(
    (spentCents * weightBetween(year, month, 1, daysInMonth(year, month))) /
      weightBetween(year, month, 1, day),
  );
  const targetCents = hasLimit ? limitCents : projectedCents;
  return { actual, expected: expectedCumulative(targetCents, year, month), targetCents, hasLimit };
}

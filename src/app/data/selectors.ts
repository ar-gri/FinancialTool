import {
  BudgetLimit,
  Category,
  Cents,
  IsoDate,
  MonthKey,
  PocketMoneyEntry,
  PocketMoneySpend,
  Transaction,
} from './model';
import { addMonths } from './month';

export interface CategorySpend {
  category: Category;
  spentCents: Cents;
  /** Base limit plus the rolled-over amount; `null` when the category has no limit. */
  limitCents: Cents | null;
  /** Unspent budget carried in from the previous month; 0 unless the category rolls over. */
  rolloverCents: Cents;
  /** `spentCents / limitCents`; `null` when the category has no limit. */
  usedRatio: number | null;
}

export function monthOf(date: IsoDate): MonthKey {
  return date.slice(0, 7);
}

export function monthTotal(transactions: readonly Transaction[], month: MonthKey): Cents {
  return transactions
    .filter((t) => monthOf(t.date) === month)
    .reduce((sum, t) => sum + t.amountCents, 0);
}

/**
 * Budget carried into `month` for a category with rollover: what the previous month's base limit
 * left unspent, never negative. Only one month is carried, so a rolled-over amount does not
 * itself roll over again. 0 without rollover or without a limit.
 */
export function rolloverCents(
  category: Category,
  transactions: readonly Transaction[],
  month: MonthKey,
): Cents {
  const limit = category.monthlyLimitCents;
  if (!category.rollover || !limit) return 0;
  if (category.rolloverResetMonth && month <= category.rolloverResetMonth) return 0;
  const previous = addMonths(month, -1);
  const spent = transactions
    .filter((t) => t.categoryId === category.id && monthOf(t.date) === previous)
    .reduce((sum, t) => sum + t.amountCents, 0);
  return Math.max(0, limit - spent);
}

/** One entry per category, in category order, including categories with no spend. */
export function categorySpend(
  categories: readonly Category[],
  transactions: readonly Transaction[],
  month: MonthKey,
): CategorySpend[] {
  const spent = new Map<string, Cents>();
  for (const t of transactions) {
    if (monthOf(t.date) === month) {
      spent.set(t.categoryId, (spent.get(t.categoryId) ?? 0) + t.amountCents);
    }
  }
  return categories.map((category) => {
    const spentCents = spent.get(category.id) ?? 0;
    const base = category.monthlyLimitCents;
    const rollover = rolloverCents(category, transactions, month);
    const limitCents = base ? base + rollover : null;
    return {
      category,
      spentCents,
      limitCents,
      rolloverCents: rollover,
      usedRatio: limitCents ? spentCents / limitCents : null,
    };
  });
}

const FIXED_DEFAULT_NAMES = new Set(['rent', 'miete', 'subscriptions', 'abos']);

/**
 * Whether a category's spend counts toward the forecast. An explicit choice wins; categories saved
 * before the choice existed are fixed when they carry the default name Rent or Subscriptions.
 */
export function isVariableCategory(category: Category): boolean {
  return category.variable ?? !FIXED_DEFAULT_NAMES.has(category.name.trim().toLowerCase());
}

/** Spent in `month` from the pocket money entry `pocketId`. */
export function pocketSpentBy(
  spends: readonly PocketMoneySpend[],
  pocketId: string,
  month: MonthKey,
): Cents {
  return pocketSpentTotal(
    spends.filter((s) => s.pocketId === pocketId),
    month,
  );
}

/**
 * Transactions of `month` in fixed-cost categories, newest first. Bookings made by a recurring item
 * are left out: the item itself is already listed as a fixed cost.
 */
export function fixedCostTransactions(
  categories: readonly Category[],
  transactions: readonly Transaction[],
  month: MonthKey,
): Transaction[] {
  const fixedIds = new Set(categories.filter((c) => !isVariableCategory(c)).map((c) => c.id));
  return transactions
    .filter(
      (t) => monthOf(t.date) === month && t.source !== 'recurring' && fixedIds.has(t.categoryId),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Total spent from the pocket money in `month`. */
export function pocketSpentTotal(spends: readonly PocketMoneySpend[], month: MonthKey): Cents {
  return spends.filter((s) => monthOf(s.date) === month).reduce((sum, s) => sum + s.amountCents, 0);
}

/** Pocket money paid out per month: the sum over all persons. */
export function pocketMoneyTotal(entries: readonly PocketMoneyEntry[]): Cents {
  return entries.reduce((sum, e) => sum + e.amountCents, 0);
}

/** Newest first; same-day transactions keep their stored order reversed (latest added first). */
export function recentTransactions(
  transactions: readonly Transaction[],
  count: number,
): Transaction[] {
  return transactions
    .map((t, index) => ({ t, index }))
    .sort((a, b) => b.t.date.localeCompare(a.t.date) || b.index - a.index)
    .slice(0, count)
    .map(({ t }) => t);
}

export function budgetLimits(categories: readonly Category[]): BudgetLimit[] {
  return categories.flatMap((c) =>
    c.monthlyLimitCents ? [{ categoryId: c.id, limitCents: c.monthlyLimitCents }] : [],
  );
}

/** Share of the limit from which a category is in the warning state. */
export const WARNING_RATIO = 0.8;

/** Share of the limit from which a category is over budget; reaching the limit counts. */
export const OVER_RATIO = 1;

/** The warning share of a category as a ratio: its own `warningPercent`, else `WARNING_RATIO`. */
export function warningRatioOf(category: Category): number {
  return category.warningPercent ? category.warningPercent / 100 : WARNING_RATIO;
}

export type BudgetStatus =
  { kind: 'none' } | { kind: 'ok' } | { kind: 'warning' } | { kind: 'over'; overCents: Cents };

/**
 * `warning` from 80% of the limit, `over` from 100%. `overCents` is 0 when spending exactly
 * reaches the limit.
 */
export function budgetStatus(
  spentCents: Cents,
  limitCents: Cents | null,
  warningRatio = WARNING_RATIO,
): BudgetStatus {
  if (!limitCents || limitCents <= 0) return { kind: 'none' };
  const ratio = spentCents / limitCents;
  if (ratio >= OVER_RATIO) return { kind: 'over', overCents: spentCents - limitCents };
  return ratio >= warningRatio ? { kind: 'warning' } : { kind: 'ok' };
}

/** Status of one category: `none` while paused, and the category's own warning share applies. */
export function spendStatus(spend: CategorySpend): BudgetStatus {
  if (spend.category.paused) return { kind: 'none' };
  return budgetStatus(spend.spentCents, spend.limitCents, warningRatioOf(spend.category));
}

/** Total monthly budget: the sum of all base category limits, without rollover. */
export function totalBudget(categories: readonly Category[]): Cents {
  return categories.reduce((sum, c) => sum + (c.monthlyLimitCents ?? 0), 0);
}

/** The active limited category with the highest `usedRatio`, if that ratio reaches its warning share. */
export function budgetWarning(spends: readonly CategorySpend[]): CategorySpend | null {
  let worst: CategorySpend | null = null;
  for (const s of spends) {
    if (s.category.paused) continue;
    if (s.usedRatio !== null && (worst === null || s.usedRatio > (worst.usedRatio ?? 0))) {
      worst = s;
    }
  }
  return worst && (worst.usedRatio ?? 0) >= warningRatioOf(worst.category) ? worst : null;
}

/** Spend per month of `year`, January first; always 12 entries. */
export function yearMonthTotals(transactions: readonly Transaction[], year: number): Cents[] {
  const totals: Cents[] = Array(12).fill(0);
  for (const t of transactions) {
    if (t.date.slice(0, 4) === String(year)) {
      totals[Number(t.date.slice(5, 7)) - 1] += t.amountCents;
    }
  }
  return totals;
}

/**
 * Average spend per elapsed month: all 12 for a past year, up to and including `currentMonth`
 * (1 to 12) in the current year, none (0) in a future year.
 */
export function monthlyAverage(
  yearTotalCents: Cents,
  year: number,
  currentYear: number,
  currentMonth: number,
): Cents {
  const months = year < currentYear ? 12 : year === currentYear ? currentMonth : 0;
  return months > 0 ? Math.round(yearTotalCents / months) : 0;
}

/** Categories below this share of the year total are grouped as Other. */
export const OTHER_THRESHOLD = 0.05;

export interface YearCategoryShare {
  /** `null` for the grouped Other entry. */
  category: Category | null;
  spentCents: Cents;
  /** Share of the year total, 0 to 1. */
  share: number;
}

/**
 * Spend per category over `year`, largest first. Categories below `OTHER_THRESHOLD` are merged
 * into one Other entry at the end, but only when at least two qualify. Categories without spend
 * are left out.
 */
export function yearCategoryShares(
  categories: readonly Category[],
  transactions: readonly Transaction[],
  year: number,
): YearCategoryShare[] {
  const spent = new Map<string, Cents>();
  for (const t of transactions) {
    if (t.date.slice(0, 4) === String(year)) {
      spent.set(t.categoryId, (spent.get(t.categoryId) ?? 0) + t.amountCents);
    }
  }
  const entries = categories
    .map((category) => ({ category, spentCents: spent.get(category.id) ?? 0 }))
    .filter((e) => e.spentCents > 0)
    .sort((a, b) => b.spentCents - a.spentCents);
  const total = entries.reduce((sum, e) => sum + e.spentCents, 0);
  const withShare = entries.map((e) => ({ ...e, share: e.spentCents / total }));
  const small = withShare.filter((e) => e.share < OTHER_THRESHOLD);
  if (small.length < 2) return withShare;
  const otherCents = small.reduce((sum, e) => sum + e.spentCents, 0);
  return [
    ...withShare.filter((e) => e.share >= OTHER_THRESHOLD),
    { category: null, spentCents: otherCents, share: otherCents / total },
  ];
}

import { BudgetLimit, Category, Cents, IsoDate, MonthKey, Transaction } from './model';

export interface CategorySpend {
  category: Category;
  spentCents: Cents;
  /** `spentCents / limit`; `null` when the category has no limit. */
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
    const limit = category.monthlyLimitCents;
    return { category, spentCents, usedRatio: limit ? spentCents / limit : null };
  });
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

/** Share of the limit from which a category counts as almost full. */
export const ALMOST_FULL_RATIO = 0.9;

export type BudgetStatus =
  { kind: 'none' } | { kind: 'ok' } | { kind: 'almost' } | { kind: 'over'; overCents: Cents };

/** Spending exactly at the limit is "almost" full; "over" starts at the first cent above it. */
export function budgetStatus(spentCents: Cents, limitCents: Cents | null): BudgetStatus {
  if (!limitCents || limitCents <= 0) return { kind: 'none' };
  if (spentCents > limitCents) return { kind: 'over', overCents: spentCents - limitCents };
  return spentCents / limitCents >= ALMOST_FULL_RATIO ? { kind: 'almost' } : { kind: 'ok' };
}

/** Total monthly budget: the sum of all category limits. */
export function totalBudget(categories: readonly Category[]): Cents {
  return categories.reduce((sum, c) => sum + (c.monthlyLimitCents ?? 0), 0);
}

/** Share of its limit at which a category triggers the overview warning. */
export const WARNING_RATIO = 0.8;

/** The limited category with the highest `usedRatio`, if that ratio reaches `WARNING_RATIO`. */
export function budgetWarning(spends: readonly CategorySpend[]): CategorySpend | null {
  let worst: CategorySpend | null = null;
  for (const s of spends) {
    if (s.usedRatio !== null && (worst === null || s.usedRatio > (worst.usedRatio ?? 0))) {
      worst = s;
    }
  }
  return worst && (worst.usedRatio ?? 0) >= WARNING_RATIO ? worst : null;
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

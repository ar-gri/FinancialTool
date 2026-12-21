import {
  BudgetLimit,
  Category,
  Cents,
  IsoDate,
  LimitPeriod,
  MonthKey,
  PocketMoneyEntry,
  PocketMoneySpend,
  Transaction,
} from './model';
import { addMonths } from './month';
import { partsOf } from './split';

export interface CategorySpend {
  category: Category;
  spentCents: Cents;
  /** Base limit of the month plus the rolled-over amount; `null` when the category has no limit then. */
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
 * The base limit of `category` in `month`: the one that applied back then for a month covered by
 * `limitHistory`, else the current one. Without `month` the current limit.
 */
export function limitInMonth(category: Category, month?: MonthKey): Cents | null {
  if (month !== undefined) {
    for (const period of category.limitHistory ?? []) {
      if (month <= period.until) return period.limitCents;
    }
  }
  return category.monthlyLimitCents;
}

/**
 * `category` with `limitCents` as its limit from `from` on. The months before `from` keep the
 * limit they had, so a change never rewrites them. Returns the same object when nothing changes.
 */
export function withLimitFrom(
  category: Category,
  limitCents: Cents | null,
  from: MonthKey,
): Category {
  const until = addMonths(from, -1);
  const history: LimitPeriod[] = (category.limitHistory ?? []).filter((p) => p.until < until);
  history.push({ until, limitCents: limitInMonth(category, until) });
  // Merge neighbours with the same limit; trailing periods equal to the new limit are redundant.
  const merged: LimitPeriod[] = [];
  for (const period of history) {
    const last = merged[merged.length - 1];
    if (last && last.limitCents === period.limitCents) last.until = period.until;
    else merged.push({ ...period });
  }
  while (merged.length > 0 && merged[merged.length - 1].limitCents === limitCents) merged.pop();

  const { limitHistory: _old, ...rest } = category;
  const next: Category = merged.length > 0 ? { ...rest, limitHistory: merged } : rest;
  next.monthlyLimitCents = limitCents;
  const same =
    limitCents === category.monthlyLimitCents &&
    JSON.stringify(category.limitHistory ?? []) === JSON.stringify(merged);
  return same ? category : next;
}

/**
 * Budget carried into `month` for a category with rollover: what the previous month's base limit
 * (the one that applied then) left unspent, never negative. Only one month is carried, so a
 * rolled-over amount does not itself roll over again. 0 without rollover or without a limit in
 * `month` or the month before.
 */
export function rolloverCents(
  category: Category,
  transactions: readonly Transaction[],
  month: MonthKey,
): Cents {
  if (!category.rollover || !limitInMonth(category, month)) return 0;
  if (category.rolloverResetMonth && month <= category.rolloverResetMonth) return 0;
  const previous = addMonths(month, -1);
  const limit = limitInMonth(category, previous);
  if (!limit) return 0;
  let spent = 0;
  for (const t of transactions) {
    if (monthOf(t.date) !== previous) continue;
    for (const part of partsOf(t)) {
      if (part.categoryId === category.id) spent += part.amountCents;
    }
  }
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
      for (const part of partsOf(t)) {
        spent.set(part.categoryId, (spent.get(part.categoryId) ?? 0) + part.amountCents);
      }
    }
  }
  return categories.map((category) => {
    const spentCents = spent.get(category.id) ?? 0;
    const base = limitInMonth(category, month);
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

/** Most spent first; categories with equal spend keep their order. */
export function sortBySpent<T extends { spentCents: Cents }>(spends: readonly T[]): T[] {
  return [...spends].sort((a, b) => b.spentCents - a.spentCents);
}

const FIXED_DEFAULT_NAMES = new Set(['rent', 'miete', 'subscriptions', 'abos']);

/**
 * Budget card order: variable budgets first, most used up first, then fixed budgets, least used
 * up first. In each group, budgets without a limit or paused ones come last. Ties fall back to
 * the higher spend, then the category name.
 */
export function sortBudgetCards<T extends CategorySpend>(spends: readonly T[]): T[] {
  const rank = (s: T) => (isVariableCategory(s.category) ? 0 : 1);
  const unranked = (s: T) => s.usedRatio === null || !!s.category.paused;
  return [...spends].sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (unranked(a) !== unranked(b)) return unranked(a) ? 1 : -1;
    const ratioA = unranked(a) ? 0 : a.usedRatio!;
    const ratioB = unranked(b) ? 0 : b.usedRatio!;
    if (ratioA !== ratioB) return rank(a) === 0 ? ratioB - ratioA : ratioA - ratioB;
    return b.spentCents - a.spentCents || a.category.name.localeCompare(b.category.name);
  });
}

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
 * are left out: the item itself is already listed as a fixed cost. A split transaction appears
 * with only its fixed-cost parts: its amount is their sum and its category the first of them.
 */
export function fixedCostTransactions(
  categories: readonly Category[],
  transactions: readonly Transaction[],
  month: MonthKey,
): Transaction[] {
  const fixedIds = new Set(categories.filter((c) => !isVariableCategory(c)).map((c) => c.id));
  return transactions
    .filter((t) => monthOf(t.date) === month && t.source !== 'recurring')
    .flatMap((t): Transaction[] => {
      const fixed = partsOf(t).filter((p) => fixedIds.has(p.categoryId));
      if (fixed.length === 0) return [];
      if (fixed.length === partsOf(t).length) return [t];
      const { splits: _splits, ...rest } = t;
      return [
        {
          ...rest,
          amountCents: fixed.reduce((sum, p) => sum + p.amountCents, 0),
          categoryId: fixed[0].categoryId,
        },
      ];
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Total spent from the pocket money in `month`. */
export function pocketSpentTotal(spends: readonly PocketMoneySpend[], month: MonthKey): Cents {
  return spends.filter((s) => monthOf(s.date) === month).reduce((sum, s) => sum + s.amountCents, 0);
}

/** First month whose leftover pocket money carries over; leftover from earlier months counts as zero. */
export const POCKET_CARRY_START: MonthKey = '2026-12';

/**
 * Pocket money a person carries into `month`: what was left at the end of the previous month,
 * including what that month itself carried in. Carrying starts with the leftover of
 * {@link POCKET_CARRY_START}, so every month up to and including it gets 0. A month that ended
 * over budget carries 0, never a negative amount. Entries have no history, so the current amount
 * applies to every month.
 */
export function pocketCarryIn(
  entry: PocketMoneyEntry,
  spends: readonly PocketMoneySpend[],
  month: MonthKey,
): Cents {
  if (month <= POCKET_CARRY_START) return 0;
  const spentByMonth = new Map<MonthKey, Cents>();
  for (const s of spends) {
    if (s.pocketId !== entry.id) continue;
    const m = monthOf(s.date);
    if (m < POCKET_CARRY_START || m >= month) continue;
    spentByMonth.set(m, (spentByMonth.get(m) ?? 0) + s.amountCents);
  }
  let carry = 0;
  for (let m = POCKET_CARRY_START; m < month; m = addMonths(m, 1)) {
    carry = Math.max(0, entry.amountCents + carry - (spentByMonth.get(m) ?? 0));
  }
  return carry;
}

/** Pocket money paid out per month: the sum over all persons. */
export function pocketMoneyTotal(entries: readonly PocketMoneyEntry[]): Cents {
  return entries.reduce((sum, e) => sum + e.amountCents, 0);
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

/**
 * Total monthly budget: the sum of all base category limits, without rollover. With `month` the
 * limits that applied in that month, else the current ones.
 */
export function totalBudget(categories: readonly Category[], month?: MonthKey): Cents {
  return categories.reduce((sum, c) => sum + (limitInMonth(c, month) ?? 0), 0);
}

/** The active limited category with the highest `usedRatio`, if that ratio reaches its warning share. */
export function budgetWarning(spends: readonly CategorySpend[]): CategorySpend | null {
  let worst: CategorySpend | null = null;
  for (const s of spends) {
    if (s.category.paused || s.usedRatio === null) continue;
    if (s.usedRatio < warningRatioOf(s.category)) continue;
    if (worst === null || s.usedRatio > (worst.usedRatio ?? 0)) worst = s;
  }
  return worst;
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
      for (const part of partsOf(t)) {
        spent.set(part.categoryId, (spent.get(part.categoryId) ?? 0) + part.amountCents);
      }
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

export type ComparisonReference = 'previous' | 'average3';

export interface CategoryComparison {
  category: Category;
  spentCents: Cents;
  /** Spend in the reference period; `null` when the reference has no data at all. */
  referenceCents: Cents | null;
  /** `spentCents - referenceCents`; `null` without a reference. Positive means more spend. */
  diffCents: Cents | null;
  /** `diffCents / referenceCents`; `null` without a reference or when the reference is 0. */
  diffRatio: number | null;
}

/**
 * Compares each category's spend in `month` with the previous month or with the average of the
 * three months before it. Months without any transaction are skipped and do not count as zero
 * spend, so one empty month does not drag the average down. A reference with no month that has
 * data yields `null` figures. Categories with no spend in both periods are left out; the rest is
 * ordered by spend, most first.
 */
export function categoryComparison(
  categories: readonly Category[],
  transactions: readonly Transaction[],
  month: MonthKey,
  reference: ComparisonReference,
): CategoryComparison[] {
  const count = reference === 'previous' ? 1 : 3;
  const months = Array.from({ length: count }, (_, i) => addMonths(month, -(i + 1)));
  const withData = months.filter((m) => transactions.some((t) => monthOf(t.date) === m));
  const sums = (target: readonly MonthKey[]) => {
    const spent = new Map<string, Cents>();
    for (const t of transactions) {
      if (!target.includes(monthOf(t.date))) continue;
      for (const part of partsOf(t)) {
        spent.set(part.categoryId, (spent.get(part.categoryId) ?? 0) + part.amountCents);
      }
    }
    return spent;
  };
  const current = sums([month]);
  const past = sums(withData);
  return categories
    .map((category) => {
      const spentCents = current.get(category.id) ?? 0;
      const referenceCents =
        withData.length === 0 ? null : Math.round((past.get(category.id) ?? 0) / withData.length);
      const diffCents = referenceCents === null ? null : spentCents - referenceCents;
      return {
        category,
        spentCents,
        referenceCents,
        diffCents,
        diffRatio: diffCents === null || !referenceCents ? null : diffCents / referenceCents,
      };
    })
    .filter((c) => c.spentCents > 0 || (c.referenceCents ?? 0) > 0)
    .sort((a, b) => b.spentCents - a.spentCents);
}

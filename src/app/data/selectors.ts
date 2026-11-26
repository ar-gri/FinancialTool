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

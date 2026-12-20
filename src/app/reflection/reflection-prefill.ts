import { Category, Cents, Deposit, MonthKey, SavingsTransfer, Transaction } from '../data/model';
import { addMonths, monthKeyOf } from '../data/month';
import { CategorySpend, categorySpend, monthOf, monthTotal, spendStatus } from '../data/selectors';
import { TextKey } from '../i18n/en';

/** How many of the month's largest expenses are offered as the "biggest unplanned expense". */
export const BIGGEST_EXPENSE_COUNT = 5;

/** Ready-made goals for next month, shown as chips; the user may also write their own. */
export const GOAL_SUGGESTIONS: readonly TextKey[] = [
  'reflection.suggestion.cook',
  'reflection.suggestion.impulse',
  'reflection.suggestion.save',
  'reflection.suggestion.track',
];

/** The month just before the one containing `today`. */
export function previousMonth(today: Date): MonthKey {
  return addMonths(monthKeyOf(today), -1);
}

/** Money received in `month`. */
export function monthIncome(deposits: readonly Deposit[], month: MonthKey): Cents {
  return deposits.filter((d) => monthOf(d.date) === month).reduce((s, d) => s + d.amountCents, 0);
}

/** Total spent in `month`; a split expense counts once with its full amount. */
export function monthSpent(transactions: readonly Transaction[], month: MonthKey): Cents {
  return monthTotal(transactions, month);
}

/**
 * What the user saved in `month`: the savings transfers when there are any, else what was left of
 * the income. Never negative, because overspending is not saving.
 */
export function monthSaved(
  transfers: readonly SavingsTransfer[],
  deposits: readonly Deposit[],
  transactions: readonly Transaction[],
  month: MonthKey,
): Cents {
  const moved = transfers.filter((t) => monthOf(t.date) === month);
  if (moved.length > 0) return moved.reduce((s, t) => s + t.amountCents, 0);
  return Math.max(0, monthIncome(deposits, month) - monthSpent(transactions, month));
}

/** Categories whose spending went over their limit in `month`, the largest overspend first. */
export function overBudgetCategories(
  categories: readonly Category[],
  transactions: readonly Transaction[],
  month: MonthKey,
): CategorySpend[] {
  return categorySpend(categories, transactions, month)
    .filter((spend) => {
      const status = spendStatus(spend);
      return status.kind === 'over' && status.overCents > 0;
    })
    .sort((a, b) => b.spentCents - (b.limitCents ?? 0) - (a.spentCents - (a.limitCents ?? 0)));
}

/** The largest one-off expenses of `month`; fixed costs booked by a recurring item are left out. */
export function biggestExpenses(
  transactions: readonly Transaction[],
  month: MonthKey,
  count = BIGGEST_EXPENSE_COUNT,
): Transaction[] {
  return transactions
    .filter((t) => monthOf(t.date) === month && t.source !== 'recurring')
    .sort((a, b) => b.amountCents - a.amountCents)
    .slice(0, count);
}

/** Whether there is anything to reflect on: at least one expense or income in `month`. */
export function hasActivity(
  transactions: readonly Transaction[],
  deposits: readonly Deposit[],
  month: MonthKey,
): boolean {
  return (
    transactions.some((t) => monthOf(t.date) === month) ||
    deposits.some((d) => monthOf(d.date) === month)
  );
}

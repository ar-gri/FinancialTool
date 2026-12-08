import { Cents, Transaction, TransactionSplit } from './model';

/** The most parts one expense can have. */
export const MAX_SPLIT_PARTS = 20;

/**
 * Whether `parts` is a valid split of `totalCents`: two or more parts, each a positive whole
 * number of cents, adding up to the total.
 */
export function isValidSplit(totalCents: Cents, parts: readonly TransactionSplit[]): boolean {
  return (
    Array.isArray(parts) &&
    parts.length >= 2 &&
    parts.length <= MAX_SPLIT_PARTS &&
    parts.every((p) => Number.isSafeInteger(p.amountCents) && p.amountCents > 0) &&
    parts.reduce((sum, p) => sum + p.amountCents, 0) === totalCents
  );
}

/** Whether the expense carries a split that adds up; a stale or malformed one does not count. */
export function hasSplit(t: Pick<Transaction, 'amountCents' | 'splits'>): boolean {
  return !!t.splits && isValidSplit(t.amountCents, t.splits);
}

/** What is left of `totalCents` after `parts`; negative when the parts exceed it. */
export function splitRemainder(totalCents: Cents, parts: readonly { amountCents: Cents }[]): Cents {
  return totalCents - parts.reduce((sum, p) => sum + p.amountCents, 0);
}

/**
 * The parts of an expense that budgets and statistics count: its valid split, or the whole amount
 * in its category. A stored split that no longer adds up, for example after an older app version
 * changed the amount, counts as one part.
 */
export function partsOf(
  t: Pick<Transaction, 'amountCents' | 'categoryId' | 'splits'>,
): readonly TransactionSplit[] {
  return t.splits && isValidSplit(t.amountCents, t.splits)
    ? t.splits
    : [{ categoryId: t.categoryId, amountCents: t.amountCents }];
}

/** The category of the largest part; the first one on a tie. */
export function primaryCategoryOf(parts: readonly TransactionSplit[]): string {
  return parts.reduce((best, p) => (p.amountCents > best.amountCents ? p : best)).categoryId;
}

/** Whether any part of the expense is in `categoryId`. */
export function touchesCategory(
  t: Pick<Transaction, 'amountCents' | 'categoryId' | 'splits'>,
  categoryId: string,
): boolean {
  return partsOf(t).some((p) => p.categoryId === categoryId);
}

/**
 * Moves an expense, and the parts of its split, to other categories: `moves` maps an old category
 * id to its new one. Parts that end up in the same category merge into one, and a split left with
 * a single part becomes a plain expense. Returns `t` itself when nothing moves.
 */
export function moveTransactionCategories(
  t: Transaction,
  moves: ReadonlyMap<string, string>,
): Transaction {
  const splits0 = Array.isArray(t.splits) ? t.splits : undefined;
  const touched = moves.has(t.categoryId) || !!splits0?.some((p) => moves.has(p.categoryId));
  if (!touched) return t;
  const { splits: _stored, ...rest } = t;
  const splits = splits0;
  const categoryId = moves.get(t.categoryId) ?? t.categoryId;
  if (!splits) return { ...rest, categoryId };
  const merged: TransactionSplit[] = [];
  for (const part of splits) {
    const to = moves.get(part.categoryId) ?? part.categoryId;
    const same = merged.find((m) => m.categoryId === to);
    if (same) same.amountCents += part.amountCents;
    else merged.push({ categoryId: to, amountCents: part.amountCents });
  }
  return merged.length < 2
    ? { ...rest, categoryId: merged[0]?.categoryId ?? categoryId }
    : { ...rest, categoryId: primaryCategoryOf(merged), splits: merged };
}

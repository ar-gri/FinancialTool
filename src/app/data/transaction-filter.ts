import { Cents, IsoDate, Transaction } from './model';

/** Criteria for the transaction list. A criterion that is empty or `null` does not restrict. */
export interface TransactionFilter {
  /** Words that must all appear in the note (payee and purpose), ignoring case. */
  text: string;
  categoryId: string | null;
  /** Inclusive lower bound of the amount. */
  minCents: Cents | null;
  /** Inclusive upper bound of the amount. */
  maxCents: Cents | null;
  /** First day, inclusive. */
  from: IsoDate | null;
  /** Last day, inclusive. */
  to: IsoDate | null;
}

export const EMPTY_FILTER: TransactionFilter = {
  text: '',
  categoryId: null,
  minCents: null,
  maxCents: null,
  from: null,
  to: null,
};

/** The criteria of `filter` that restrict the list, in display order. */
export function activeCriteria(filter: TransactionFilter): (keyof TransactionFilter)[] {
  const keys = Object.keys(EMPTY_FILTER) as (keyof TransactionFilter)[];
  return keys.filter((key) => (key === 'text' ? filter.text.trim() !== '' : filter[key] !== null));
}

export function isFilterActive(filter: TransactionFilter): boolean {
  return activeCriteria(filter).length > 0;
}

/** Transactions matching every criterion, newest first; equal dates keep their stored order. */
export function filterTransactions(
  transactions: readonly Transaction[],
  filter: TransactionFilter,
): Transaction[] {
  const words = filter.text.toLowerCase().split(/\s+/).filter(Boolean);
  return transactions
    .filter((t) => {
      const note = t.note.toLowerCase();
      return (
        words.every((w) => note.includes(w)) &&
        (filter.categoryId === null || t.categoryId === filter.categoryId) &&
        (filter.minCents === null || t.amountCents >= filter.minCents) &&
        (filter.maxCents === null || t.amountCents <= filter.maxCents) &&
        (filter.from === null || t.date >= filter.from) &&
        (filter.to === null || t.date <= filter.to)
      );
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

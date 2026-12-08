import { Cents, Deposit, IsoDate, Transaction, TransactionSplit } from './model';
import { isValidSplit } from './split';

/** What the filter reads from an entry. `amountCents` may be signed; the bounds compare its size. */
export interface Filterable {
  note: string;
  /** Purpose text of a synced booking; searched together with the note. */
  purpose?: string;
  categoryId: string | null;
  /** The parts of a split expense; the filter looks at the category of every part. */
  splits?: readonly TransactionSplit[];
  amountCents: Cents;
  date: IsoDate;
}

/** One line of the transaction list: an expense (negative amount) or income (positive amount). */
export interface TransactionRow extends Filterable {
  id: string;
  kind: 'expense' | 'income';
  /** Receipt of an expense, as stored on the transaction. */
  receipt?: string;
  /** False for entries that came from the bank or an import; only entries added in the app can be deleted. */
  deletable: boolean;
}

/** Expenses and income as list rows, expenses with a negative sign. */
export function toRows(
  transactions: readonly Transaction[],
  deposits: readonly Deposit[],
): TransactionRow[] {
  return [
    ...transactions.map((t): TransactionRow => ({
      id: t.id,
      kind: 'expense',
      amountCents: -t.amountCents,
      categoryId: t.categoryId,
      date: t.date,
      note: t.note,
      deletable: t.source !== 'import' && t.externalId === undefined,
      ...(t.splits && isValidSplit(t.amountCents, t.splits) && { splits: t.splits }),
      ...(t.purpose && { purpose: t.purpose }),
      ...(t.receipt && { receipt: t.receipt }),
    })),
    ...deposits.map((d): TransactionRow => ({
      id: d.id,
      kind: 'income',
      amountCents: d.amountCents,
      categoryId: d.categoryId ?? null,
      date: d.date,
      note: d.payee,
      deletable: d.externalId === undefined,
      ...(d.purpose && { purpose: d.purpose }),
    })),
  ];
}

/** Criteria for the transaction list. A criterion that is empty or `null` does not restrict. */
export interface TransactionFilter {
  /** Words that must all appear in the note (payee and purpose), ignoring case. */
  text: string;
  categoryId: string | null;
  /** Inclusive lower bound of the amount, ignoring the sign. */
  minCents: Cents | null;
  /** Inclusive upper bound of the amount, ignoring the sign. */
  maxCents: Cents | null;
  /** First day, inclusive. */
  from: IsoDate | null;
  /** Last day, inclusive. */
  to: IsoDate | null;
  /** Only expenses or only income. */
  kind: TransactionRow['kind'] | null;
  /** Categories whose entries are left out. */
  excludeCategoryIds: readonly string[] | null;
}

export const EMPTY_FILTER: TransactionFilter = {
  text: '',
  categoryId: null,
  minCents: null,
  maxCents: null,
  from: null,
  to: null,
  kind: null,
  excludeCategoryIds: null,
};

/** The criteria of `filter` that restrict the list, in display order. */
export function activeCriteria(filter: TransactionFilter): (keyof TransactionFilter)[] {
  const keys = Object.keys(EMPTY_FILTER) as (keyof TransactionFilter)[];
  return keys.filter((key) => (key === 'text' ? filter.text.trim() !== '' : filter[key] !== null));
}

export function isFilterActive(filter: TransactionFilter): boolean {
  return activeCriteria(filter).length > 0;
}

/** Entries matching every criterion, newest first; equal dates keep their stored order. */
export function filterTransactions<T extends Filterable & { kind?: TransactionRow['kind'] }>(
  transactions: readonly T[],
  filter: TransactionFilter,
): T[] {
  const words = filter.text.toLowerCase().split(/\s+/).filter(Boolean);
  return transactions
    .filter((t) => {
      const note = `${t.note} ${t.purpose ?? ''}`.toLowerCase();
      const size = Math.abs(t.amountCents);
      const categories =
        Array.isArray(t.splits) && t.splits.length
          ? t.splits.map((p) => p.categoryId)
          : [t.categoryId];
      return (
        words.every((w) => note.includes(w)) &&
        (filter.categoryId === null || categories.includes(filter.categoryId)) &&
        (filter.minCents === null || size >= filter.minCents) &&
        (filter.maxCents === null || size <= filter.maxCents) &&
        (filter.from === null || t.date >= filter.from) &&
        (filter.to === null || t.date <= filter.to) &&
        (filter.kind === null || t.kind === filter.kind) &&
        (filter.excludeCategoryIds === null ||
          categories.some((id) => id === null || !filter.excludeCategoryIds!.includes(id)))
      );
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

import { Category, Cents, IsoDate, Transaction } from '../data/model';
import { TextKey } from '../i18n/en';
import { englishTranslate, Translate } from '../i18n/translate';
import { CategoryKeywords, keywordMatcher } from '../data/keywords';
import { normalizePayee } from '../data/store';
import { ParsedRow } from './statement';

/** A new expense in the preview. `categoryId` is `null` until a rule or the user picks one. */
export interface PreviewRow {
  date: IsoDate;
  payee: string;
  /** Positive. */
  amountCents: Cents;
  categoryId: string | null;
  /** True once the user picked the category; only those rows teach a rule. */
  chosenByHand: boolean;
}

export interface PreparedImport {
  rows: PreviewRow[];
  duplicates: number;
  /** Incoming money; not imported because transactions are expenses only. */
  credits: number;
}

function key(date: IsoDate, cents: Cents, payee: string): string {
  return `${date}|${cents}|${normalizePayee(payee)}`;
}

/**
 * Splits parsed rows into new expenses, duplicates and credits. A row is a duplicate when an
 * existing transaction has the same date, amount and payee (the note); each existing transaction
 * matches at most one row, so two identical bookings in one file both import the first time and
 * both count as duplicates the second time. New rows get the category of a matching rule,
 * provided that category still exists; without a rule, the category of a matching keyword.
 */
export function prepareImport(
  parsed: readonly ParsedRow[],
  existing: readonly Transaction[],
  rules: Readonly<Record<string, string>>,
  categories: readonly Category[],
  keywords: CategoryKeywords = {},
): PreparedImport {
  const byKeyword = keywordMatcher(keywords, categories);
  const unmatched = new Map<string, number>();
  for (const t of existing) {
    const k = key(t.date, t.amountCents, t.note);
    unmatched.set(k, (unmatched.get(k) ?? 0) + 1);
  }
  const known = new Set(categories.map((c) => c.id));
  const result: PreparedImport = { rows: [], duplicates: 0, credits: 0 };
  for (const row of parsed) {
    if (row.amountCents > 0) {
      result.credits++;
      continue;
    }
    const cents = -row.amountCents;
    const k = key(row.date, cents, row.payee);
    const left = unmatched.get(k) ?? 0;
    if (left > 0) {
      unmatched.set(k, left - 1);
      result.duplicates++;
      continue;
    }
    const ruled = rules[normalizePayee(row.payee)];
    result.rows.push({
      date: row.date,
      payee: row.payee,
      amountCents: cents,
      categoryId: ruled && known.has(ruled) ? ruled : byKeyword(row.payee),
      chosenByHand: false,
    });
  }
  return result;
}

/** `38 new · 4 duplicates skipped`; credits are mentioned only when there are some. */
export function summaryLine(
  newCount: number,
  duplicates: number,
  credits: number,
  t: Translate = englishTranslate,
): string {
  const parts = [
    t('import.summaryNew', { count: newCount }),
    t(duplicates === 1 ? 'import.summaryDuplicate' : 'import.summaryDuplicates', {
      count: duplicates,
    }),
  ];
  if (credits > 0) {
    parts.push(
      t(credits === 1 ? 'import.summaryCredit' : 'import.summaryCredits', { count: credits }),
    );
  }
  return parts.join(' · ');
}

import { Cents } from '../data/model';

/**
 * Parses what the user typed into cents. Accepts one comma or dot as decimal separator and
 * at most two decimals. Returns `null` for anything else and for amounts that are not above zero.
 * Thousands separators are rejected on purpose: "1.234" is ambiguous between 1,234 and 1.234.
 */
export function parseAmount(text: string): Cents | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

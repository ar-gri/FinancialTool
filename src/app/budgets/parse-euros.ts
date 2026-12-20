import { Cents } from '../data/model';

/**
 * Parses a euro amount typed by the user into cents. Accepts a comma or a dot as decimal
 * separator and ignores spaces and a trailing `€`; `1.250` is read as 1250 euros (thousands dot)
 * when exactly three digits follow the dot, otherwise as a decimal. Returns `null` when the
 * text is not a number with at most two decimals.
 */
export function parseEuros(text: string): Cents | null {
  const t = text.replace(/[\s€]/g, '');
  const match = /^(\d+(?:\.\d{3})*|\d+)(?:[.,](\d{1,2}))?$/.exec(t);
  if (!match) return null;
  const euros = Number(match[1].replace(/\./g, ''));
  const cents = match[2] ? Number(match[2].padEnd(2, '0')) : 0;
  const total = euros * 100 + cents;
  return Number.isSafeInteger(total) ? total : null;
}

/**
 * The inverse of `parseEuros`: cents as text for an edit field, e.g. `1250` -> `12,50`.
 * No thousands dots and no `€`, so `parseEuros` reads it back. For display use the `money` pipe.
 * `auto` drops the decimals for whole euros, `always` keeps two.
 */
export function formatEuros(cents: Cents, fractions: 'auto' | 'always' = 'auto'): string {
  const digits = fractions === 'always' || cents % 100 !== 0 ? 2 : 0;
  return (cents / 100).toFixed(digits).replace('.', ',');
}

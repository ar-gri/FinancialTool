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

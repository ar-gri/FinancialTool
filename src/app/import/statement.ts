import { Cents, IsoDate } from '../data/model';
import { TextKey } from '../i18n/en';

/** One booking read from a statement file. `amountCents` is negative for money that left the account. */
export interface ParsedRow {
  date: IsoDate;
  payee: string;
  /** Booking text (Verwendungszweck) when the file has one; rules can match on it. */
  purpose?: string;
  amountCents: Cents;
}

/**
 * Thrown by the parsers. `message` is the English text; the view translates `key` with `params`
 * when present.
 */
export class StatementError extends Error {
  constructor(
    message: string,
    readonly key?: TextKey,
    readonly params?: Record<string, string | number>,
  ) {
    super(message);
  }
}

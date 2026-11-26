import { Cents, IsoDate } from '../data/model';

/** One booking read from a statement file. `amountCents` is negative for money that left the account. */
export interface ParsedRow {
  date: IsoDate;
  payee: string;
  amountCents: Cents;
}

/** Thrown by the parsers with a message that can be shown to the user. */
export class StatementError extends Error {}

import { parseCsvDate } from './csv';
import { ParsedRow, StatementError } from './statement';

/** Fields of one MT940 message: `:61:` statement line, `:86:` details, and so on. */
function readFields(text: string): { tag: string; value: string }[] {
  const fields: { tag: string; value: string }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const start = /^:(\d{2}[A-Z]?):(.*)$/.exec(line);
    if (start) fields.push({ tag: start[1], value: start[2] });
    // Lines without a tag continue the previous field. `-}` and `{...}` are block delimiters.
    else if (fields.length > 0 && line.trim() !== '' && !/^[-}{]/.test(line)) {
      fields[fields.length - 1].value += '\n' + line;
    }
  }
  return fields;
}

/** `:61:` is `YYMMDD[MMDD]` + mark (`C`, `D`, `RC`, `RD`) + optional funds code letter + amount with comma. */
const STATEMENT_LINE = /^(\d{2})(\d{2})(\d{2})(?:\d{4})?(R?[CD])[A-Z]?(\d+,\d{0,2})/;

/**
 * Picks payee and purpose out of a `:86:` field. German banks structure it as
 * `NNN?20text?32name?33name`; subfield 32 and 33 hold the counterparty and 20 to 23 the purpose.
 * Without a name the purpose, cut to 60 characters, is the payee. Unstructured text is both.
 */
function detailsOf(details: string): { payee: string; purpose: string } {
  const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
  if (/\?\d\d/.test(details)) {
    const subfields = new Map<string, string>();
    for (const part of details.replace(/\n/g, '').split('?').slice(1)) {
      subfields.set(part.slice(0, 2), (subfields.get(part.slice(0, 2)) ?? '') + part.slice(2));
    }
    const name = squash((subfields.get('32') ?? '') + (subfields.get('33') ?? ''));
    const purpose = squash(['20', '21', '22', '23'].map((k) => subfields.get(k) ?? '').join(' '));
    return { payee: name || purpose.slice(0, 60), purpose };
  }
  const text = squash(details);
  return { payee: text.slice(0, 60), purpose: text };
}

/** Parses an MT940 statement into rows. Throws `StatementError` when it holds no `:61:` line. */
export function parseMt940(text: string): ParsedRow[] {
  const rows: ParsedRow[] = [];
  let last: ParsedRow | null = null;
  let awaitingDetails = false;
  for (const { tag, value } of readFields(text)) {
    if (tag === '61') {
      const m = STATEMENT_LINE.exec(value.split('\n')[0]);
      if (!m)
        throw new StatementError(
          `Unreadable MT940 statement line: ${value.slice(0, 40)}`,
          'import.errorMt940Line',
          { line: value.slice(0, 40) },
        );
      const [, yy, mm, dd, mark, amount] = m;
      const [euros, fraction = ''] = amount.split(',');
      const cents = Number(euros) * 100 + Number(fraction.padEnd(2, '0'));
      // Debit and reversal of a credit take money out; credit and reversal of a debit bring it in.
      const outgoing = mark === 'D' || mark === 'RC';
      const date = parseCsvDate(`20${yy}-${mm}-${dd}`);
      if (date === null)
        throw new StatementError(
          `Invalid date in MT940 line: ${value.slice(0, 40)}`,
          'import.errorMt940Date',
          { line: value.slice(0, 40) },
        );
      // A zero amount (e.g. a fee waiver) is not a booking to import.
      if (cents === 0) {
        awaitingDetails = false;
        continue;
      }
      last = { date, payee: '', amountCents: outgoing ? -cents : cents };
      rows.push(last);
      awaitingDetails = true;
    } else if (tag === '86' && awaitingDetails && last) {
      Object.assign(last, detailsOf(value));
      awaitingDetails = false;
    }
  }
  if (rows.length === 0)
    throw new StatementError('No transactions found in the MT940 file.', 'import.errorMt940Empty');
  return rows;
}

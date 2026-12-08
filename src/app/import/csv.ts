import { Cents, IsoDate } from '../data/model';
import { ParsedRow, StatementError } from './statement';

export interface CsvTable {
  header: string[];
  records: string[][];
}

/** Column indexes into a CSV record; `-1` while a column is not chosen. */
export interface ColumnMapping {
  date: number;
  payee: number;
  amount: number;
  /** Optional: stays `-1` when the file has no booking text or the user does not need it. */
  purpose: number;
}

const DELIMITERS = [';', ',', '\t'];

function detectDelimiter(firstLine: string): string {
  let best = ';';
  let bestCount = 0;
  for (const d of DELIMITERS) {
    const count = firstLine.split(d).length - 1;
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

/** Splits CSV text into records. Quoted fields may contain delimiters, quotes (`""`) and line breaks. */
function splitRecords(text: string, delimiter: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) {
      record.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      record.push(field);
      records.push(record);
      record = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records.filter((r) => r.some((f) => f.trim() !== ''));
}

/** Reads CSV text with a header row. Throws `StatementError` when there is no header or no data row. */
export function parseCsvTable(text: string): CsvTable {
  const clean = text.replace(/^﻿/, '');
  const delimiter = detectDelimiter(clean.split(/\r?\n/, 1)[0]);
  const [header, ...records] = splitRecords(clean, delimiter);
  if (!header || records.length === 0)
    throw new StatementError('The CSV file has no data rows.', 'import.errorCsvEmpty');
  return { header: header.map((h) => h.trim()), records };
}

/** Guesses the columns from English and German header names. Unfound columns stay `-1`. */
export function guessMapping(header: readonly string[]): ColumnMapping {
  const find = (...patterns: RegExp[]): number => {
    for (const pattern of patterns) {
      const index = header.findIndex((h) => pattern.test(h));
      if (index >= 0) return index;
    }
    return -1;
  };
  // Ordered by specificity: Sparkasse exports have both "Buchungstext" (booking type) and "Verwendungszweck".
  const purposeColumn = find(
    /verwendungszweck/i,
    /buchungstext/i,
    /beschreibung|description|purpose/i,
  );
  // `name` only counts as a whole leading word, so "Kontoname" (account name) does not match.
  const payeeColumn = find(
    /empf(ä|ae)nger|auftraggeber|beg(ü|ue)nstigter|zahlungsempf|payee|merchant/i,
    /^name\b/i,
  );
  // A file with only a text column (comdirect) uses it as the payee; it is not also the purpose.
  const payee = payeeColumn >= 0 ? payeeColumn : purposeColumn;
  return {
    date: find(/buchungstag|buchungsdatum/i, /datum|date|valuta/i),
    payee,
    // `^betrag` first: Sparkasse has "Lastschrift Ursprungsbetrag" before "Betrag".
    amount: find(/^(betrag|amount)\b/i, /betrag|amount|umsatz/i),
    purpose: purposeColumn === payee ? -1 : purposeColumn,
  };
}

/** Parses `YYYY-MM-DD`, `DD.MM.YYYY` and `DD.MM.YY`; `null` for anything else or an impossible day. */
export function parseCsvDate(text: string): IsoDate | null {
  const t = text.trim();
  let year: number, month: number, day: number;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/.exec(t))) {
    [day, month] = [Number(m[1]), Number(m[2])];
    year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  } else return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1) return null;
  if (check.getUTCDate() !== day) return null;
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/**
 * Parses a signed amount in German (`-1.234,56`) or English (`-1,234.56`, `-12.50`) notation, with
 * optional `€`/`EUR` and a trailing minus. A lone separator followed by three digits counts as a
 * thousands separator. Returns `null` for anything else and for zero.
 */
export function parseCsvAmount(text: string): Cents | null {
  let t = text.replace(/\s|€|EUR/gi, '');
  let negative = false;
  if (t.startsWith('-') || t.startsWith('+')) {
    negative = t.startsWith('-');
    t = t.slice(1);
  } else if (t.endsWith('-')) {
    negative = true;
    t = t.slice(0, -1);
  }
  const lastComma = t.lastIndexOf(',');
  const lastDot = t.lastIndexOf('.');
  const decimalAt = Math.max(lastComma, lastDot);
  let integer = t;
  let fraction = '';
  if (decimalAt >= 0) {
    const after = t.length - decimalAt - 1;
    const other = lastComma > lastDot ? '.' : ',';
    const sole = !t.includes(other);
    // "1.234" and "1.234.567" (one kind of separator, last group of three) are thousands separators; "12,5" and "12.50" are decimals.
    if (!(sole && after === 3)) {
      integer = t.slice(0, decimalAt);
      // The decimal separator must not also group thousands ("12,345,6").
      if (integer.includes(t[decimalAt])) return null;
      fraction = t.slice(decimalAt + 1);
    }
  }
  if (!/^(\d+|\d{1,3}([.,]\d{3})+)$/.test(integer)) return null;
  integer = integer.replace(/[.,]/g, '');
  if (!/^\d{0,2}$/.test(fraction)) return null;
  const cents = Number(integer) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents === 0) return null;
  return negative ? -cents : cents;
}

/**
 * Applies the mapping to every record. Records with an unreadable date or amount are counted in
 * `skipped` instead of failing the whole file. Throws `StatementError` when a column is not chosen.
 */
export function rowsFromCsv(
  table: CsvTable,
  mapping: ColumnMapping,
): { rows: ParsedRow[]; skipped: number } {
  const { date, payee, amount, purpose } = mapping;
  if (date < 0 || payee < 0 || amount < 0) {
    throw new StatementError(
      'Choose a column for date, payee and amount.',
      'import.errorCsvColumns',
    );
  }
  const rows: ParsedRow[] = [];
  let skipped = 0;
  for (const record of table.records) {
    const isoDate = parseCsvDate(record[date] ?? '');
    const cents = parseCsvAmount(record[amount] ?? '');
    if (isoDate === null || cents === null) skipped++;
    else {
      const row: ParsedRow = {
        date: isoDate,
        payee: (record[payee] ?? '').trim(),
        amountCents: cents,
      };
      if (purpose >= 0) row.purpose = (record[purpose] ?? '').trim();
      rows.push(row);
    }
  }
  return { rows, skipped };
}

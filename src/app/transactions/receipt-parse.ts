import { Cents } from '../data/model';
import { isoDateOf } from './iso-date';

/** What could be read from a receipt. A field is absent when nothing plausible was found. */
export interface ReceiptSuggestion {
  amountCents?: Cents;
  /** `YYYY-MM-DD`, like the date field of the dialog. */
  date?: string;
  payee?: string;
}

const AMOUNT = /(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?!\d)/g;
const TOTAL_WORDS = /summe|gesamt|total|zu zahlen|zahlbetrag|endbetrag|betrag/i;
// Lines whose amounts are never the price paid.
const NEVER_TOTAL = /zwischen|gegeben|rückgeld|rueckgeld|wechselgeld/i;
// Tax lines are skipped unless they are also a total line ("Gesamtbetrag inkl. MwSt 12,34").
const TAX_OR_NET = /\b(mwst|ust|mehrwertsteuer|steuer|netto|pfand)\b/i;
const HEADER_LINES = 5;
const PAYEE_MAX = 60;

function amountsIn(line: string): Cents[] {
  return [...line.matchAll(AMOUNT)].map(
    (m) => Number(m[1].replace(/\./g, '')) * 100 + Number(m[2]),
  );
}

function findAmount(lines: string[]): Cents | undefined {
  const keyed: Cents[] = [];
  const all: Cents[] = [];
  lines.forEach((line, i) => {
    const found = amountsIn(line);
    const isTotal = TOTAL_WORDS.test(line);
    if (NEVER_TOTAL.test(line) || (TAX_OR_NET.test(line) && !isTotal)) return;
    all.push(...found);
    if (!isTotal) return;
    // The amount may stand on the next line when the receipt is laid out in columns.
    keyed.push(...(found.length ? found : amountsIn(lines[i + 1] ?? '')));
  });
  const pool = keyed.length ? keyed : all;
  const best = Math.max(0, ...pool);
  return best > 0 ? best : undefined;
}

function findDate(lines: string[], today: Date): string | undefined {
  const limit = isoDateOf(today);
  for (const line of lines) {
    for (const m of line.matchAll(/(?<!\d)(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})(?!\d)/g)) {
      const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      const iso = validIso(year, Number(m[2]), Number(m[1]));
      if (iso && iso <= limit) return iso;
    }
    for (const m of line.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) {
      const iso = validIso(Number(m[1]), Number(m[2]), Number(m[3]));
      if (iso && iso <= limit) return iso;
    }
  }
  return undefined;
}

function validIso(year: number, month: number, day: number): string | undefined {
  if (year < 2000) return undefined;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return undefined;
  }
  return isoDateOf(date);
}

/** The merchant name is usually the first line of text at the top of the receipt. */
function findPayee(lines: string[]): string | undefined {
  for (const line of lines.slice(0, HEADER_LINES)) {
    const letters = (line.match(/\p{L}/gu) ?? []).length;
    const digits = (line.match(/\d/g) ?? []).length;
    if (letters < 3 || digits > 3 || line.length > PAYEE_MAX) continue;
    if (letters / line.length < 0.6) continue;
    if (/^(tel|fax|www|http|ust|steuer|kasse|beleg)/i.test(line)) continue;
    return line;
  }
  return undefined;
}

/** Reads amount, date and payee from the recognized text lines, which may be noisy or empty. */
export function parseReceipt(rawLines: string[], today: Date = new Date()): ReceiptSuggestion {
  const lines = rawLines.map((l) => l.trim().replace(/\s+/g, ' ')).filter((l) => l !== '');
  const result: ReceiptSuggestion = {};
  const amountCents = findAmount(lines);
  const date = findDate(lines, today);
  const payee = findPayee(lines);
  if (amountCents !== undefined) result.amountCents = amountCents;
  if (date !== undefined) result.date = date;
  if (payee !== undefined) result.payee = payee;
  return result;
}

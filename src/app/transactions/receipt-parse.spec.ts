import { describe, expect, it } from 'vitest';
import { parseReceipt } from './receipt-parse';

const TODAY = new Date(2026, 11, 8);

describe('parseReceipt', () => {
  it('reads payee, date and the amount next to the total keyword', () => {
    const lines = [
      'REWE Markt GmbH',
      'Musterstr. 12',
      '10115 Berlin',
      'Milch 1,19',
      'Brot 2,49',
      'ZWISCHENSUMME 3,68',
      'SUMME EUR 3,68',
      'Gegeben 5,00',
      'Rückgeld 1,32',
      '05.12.2026 14:32',
    ];
    expect(parseReceipt(lines, TODAY)).toEqual({
      amountCents: 368,
      date: '2026-12-05',
      payee: 'REWE Markt GmbH',
    });
  });

  it('keeps a total line that mentions the tax', () => {
    expect(
      parseReceipt(['Shop', 'Gesamtbetrag inkl. MwSt 12,34', 'MwSt 19% 1,97'], TODAY).amountCents,
    ).toBe(1234);
    expect(parseReceipt(['Shop', 'Summe (inkl. 19% USt) 8,00'], TODAY).amountCents).toBe(800);
  });

  it('does not mistake words like August for tax lines', () => {
    expect(parseReceipt(['Shop', 'Rechnung August 45,00'], TODAY).amountCents).toBe(4500);
  });

  it('takes the amount from the next line when the layout is in columns', () => {
    expect(parseReceipt(['Café Luise', 'Gesamt', '12,50'], TODAY).amountCents).toBe(1250);
  });

  it('falls back to the largest amount without a total keyword', () => {
    expect(parseReceipt(['Kiosk', 'Zeitung 2,50', 'Kaffee 3,10'], TODAY).amountCents).toBe(310);
  });

  it('understands thousands separators and two-digit years', () => {
    const result = parseReceipt(['Autohaus', 'Total 1.234,56', '3.1.26'], TODAY);
    expect(result.amountCents).toBe(123456);
    expect(result.date).toBe('2026-01-03');
  });

  it('reads ISO dates', () => {
    expect(parseReceipt(['Shop', '2026-11-30'], TODAY).date).toBe('2026-11-30');
  });

  it('ignores impossible and future dates', () => {
    expect(parseReceipt(['Shop', '31.02.2026', '01.01.2027'], TODAY).date).toBeUndefined();
  });

  it('skips address, phone and number lines when looking for the payee', () => {
    const lines = ['Tel. 030 123456', '12345', 'Bäckerei Schmidt', 'Brötchen 0,50'];
    expect(parseReceipt(lines, TODAY).payee).toBe('Bäckerei Schmidt');
  });

  it('returns nothing for empty or garbage text', () => {
    expect(parseReceipt([], TODAY)).toEqual({});
    expect(parseReceipt(['', '  ', '#%&/', '1 2'], TODAY)).toEqual({});
  });
});

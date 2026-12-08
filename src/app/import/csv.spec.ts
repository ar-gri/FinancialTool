import { guessMapping, parseCsvAmount, parseCsvDate, parseCsvTable, rowsFromCsv } from './csv';
import { CSV_SAMPLE_DE, CSV_SAMPLE_EN } from './samples';
import { StatementError } from './statement';

describe('parseCsvTable and guessMapping', () => {
  it('detects the semicolon delimiter and maps German headers', () => {
    const table = parseCsvTable(CSV_SAMPLE_DE);
    expect(table.header).toEqual(['Buchungstag', 'Empfänger', 'Verwendungszweck', 'Betrag']);
    expect(table.records.length).toBe(3);
    expect(guessMapping(table.header)).toEqual({ date: 0, payee: 1, amount: 3, purpose: 2 });
  });

  it('keeps quoted delimiters, quotes and line breaks inside a field', () => {
    const table = parseCsvTable('Date,Payee,Amount\n2026-11-02,"A ""B"", C\nD",-1.00\n');
    expect(table.records).toEqual([['2026-11-02', 'A "B", C\nD', '-1.00']]);
  });

  it('strips a byte order mark and leaves unknown columns at -1', () => {
    const table = parseCsvTable('﻿foo;bar\n1;2');
    expect(table.header).toEqual(['foo', 'bar']);
    expect(guessMapping(table.header)).toEqual({ date: -1, payee: -1, amount: -1, purpose: -1 });
  });

  it('maps a comdirect header: booking text is the payee, there is no separate purpose', () => {
    const header = parseCsvTable(
      '"Buchungstag";"Wertstellung (Valuta)";"Vorgang";"Buchungstext";"Umsatz in EUR";\n' +
        '"02.11.2026";"02.11.2026";"Lastschrift";"Auftraggeber: Cafe Corner Buchungstext: Kaffee";"-4,20";',
    ).header;
    expect(guessMapping(header)).toEqual({ date: 0, payee: 3, amount: 4, purpose: -1 });
  });

  it('maps a Sparkasse CAMT header: payee, Verwendungszweck and Betrag, not Buchungstext or Ursprungsbetrag', () => {
    const header = parseCsvTable(
      '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Glaeubiger ID";' +
        '"Mandatsreferenz";"Kundenreferenz (End-to-End)";"Sammlerreferenz";"Lastschrift Ursprungsbetrag";' +
        '"Auslagenersatz Ruecklastschrift";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";' +
        '"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"\n' +
        '"DE001";"02.11.26";"02.11.26";"FOLGELASTSCHRIFT";"Rechnung 1";"";"";"";"";"";"";"Cafe";"DE002";"X";"-4,20";"EUR";"Umsatz gebucht"',
    ).header;
    expect(guessMapping(header)).toEqual({ date: 1, payee: 11, amount: 14, purpose: 4 });
  });

  it('does not take an account name column as the payee', () => {
    expect(guessMapping(['Datum', 'Kontoname', 'Verwendungszweck', 'Betrag'])).toEqual({
      date: 0,
      payee: 2,
      amount: 3,
      purpose: -1,
    });
    expect(guessMapping(['Datum', 'Kontoname', 'Name', 'Verwendungszweck', 'Betrag']).payee).toBe(2);
  });

  it('rejects a file without data rows', () => {
    expect(() => parseCsvTable('Date;Payee;Amount\n')).toThrow(StatementError);
    expect(() => parseCsvTable('')).toThrow(StatementError);
  });
});

describe('parseCsvAmount', () => {
  it.each([
    ['-12,50', -1250],
    ['-1.234,56', -123456],
    ['2.500,00', 250000],
    ['-12.50', -1250],
    ['-1,234.56', -123456],
    ['1.234', 123400],
    ['1.234.567', 123456700],
    ['12,5', 1250],
    ['5-', -500],
    ['-12,50 €', -1250],
  ])('reads %s', (text, cents) => expect(parseCsvAmount(text)).toBe(cents));

  it.each(['', 'abc', '0,00', '1,2,3x', '12,345,6'])('rejects %j', (text) =>
    expect(parseCsvAmount(text)).toBeNull(),
  );
});

describe('parseCsvDate', () => {
  it('reads ISO, German and two-digit-year dates', () => {
    expect(parseCsvDate('2026-11-02')).toBe('2026-11-02');
    expect(parseCsvDate('02.11.2026')).toBe('2026-11-02');
    expect(parseCsvDate('2.1.26')).toBe('2026-01-02');
  });

  it('rejects impossible days and other formats', () => {
    expect(parseCsvDate('31.02.2026')).toBeNull();
    expect(parseCsvDate('11/02/2026')).toBeNull();
    expect(parseCsvDate('')).toBeNull();
  });
});

describe('rowsFromCsv', () => {
  it('turns records into rows with the chosen columns', () => {
    const table = parseCsvTable(CSV_SAMPLE_EN);
    const { rows, skipped } = rowsFromCsv(table, guessMapping(table.header));
    expect(skipped).toBe(0);
    expect(rows).toEqual([
      { date: '2026-11-02', payee: 'Cafe, Corner', amountCents: -420 },
      { date: '2026-11-03', payee: 'Bahn', amountCents: -3990 },
    ]);
  });

  it('reads the purpose column only when one is chosen', () => {
    const table = parseCsvTable(CSV_SAMPLE_DE);
    const mapping = guessMapping(table.header);
    expect(rowsFromCsv(table, mapping).rows[0].purpose).toBeTypeOf('string');
    expect(rowsFromCsv(table, { ...mapping, purpose: -1 }).rows[0].purpose).toBeUndefined();
  });

  it('does not use the payee column as the purpose', () => {
    expect(guessMapping(['Datum', 'Verwendungszweck', 'Betrag']).purpose).toBe(-1);
  });

  it('counts unreadable records instead of failing', () => {
    const table = parseCsvTable(
      'Date;Payee;Amount\nnope;A;-1,00\n2026-11-02;B;x\n2026-11-02;C;-1,00',
    );
    const { rows, skipped } = rowsFromCsv(table, { date: 0, payee: 1, amount: 2, purpose: -1 });
    expect(rows.map((r) => r.payee)).toEqual(['C']);
    expect(skipped).toBe(2);
  });

  it('requires all three columns', () => {
    const table = parseCsvTable(CSV_SAMPLE_EN);
    expect(() => rowsFromCsv(table, { date: 0, payee: -1, amount: 2, purpose: -1 })).toThrow(
      StatementError,
    );
  });
});

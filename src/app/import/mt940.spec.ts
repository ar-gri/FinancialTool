import { parseMt940 } from './mt940';
import { MT940_SAMPLE } from './samples';
import { StatementError } from './statement';

describe('parseMt940', () => {
  it('reads date, signed amount and payee of every booking', () => {
    expect(parseMt940(MT940_SAMPLE).map(({ purpose: _, ...row }) => row)).toEqual([
      { date: '2026-11-02', payee: 'REWE Markt GmbH Filiale 12', amountCents: -1250 },
      { date: '2026-11-03', payee: 'Hausverwaltung Mueller', amountCents: -123456 },
      { date: '2026-11-05', payee: 'Arbeitgeber AG', amountCents: 250000 },
      { date: '2026-11-06', payee: 'Rueckbuchung Kiosk am Eck', amountCents: -500 },
    ]);
  });

  it('keeps the purpose next to the payee', () => {
    const rows = parseMt940(
      ':61:2611020102D1,00NMSC\n:86:166?00X?20Rechnung 42?21Miete?32Vermieter GmbH',
    );
    expect(rows[0]).toMatchObject({ payee: 'Vermieter GmbH', purpose: 'Rechnung 42 Miete' });
  });

  it('accepts CRLF line endings', () => {
    expect(parseMt940(MT940_SAMPLE.replace(/\n/g, '\r\n')).length).toBe(4);
  });

  it('falls back to the purpose when the name subfields are missing', () => {
    const rows = parseMt940(':61:2611020102D1,00NMSC\n:86:166?00X?20Dauerauftrag?21Sport');
    expect(rows[0]).toMatchObject({ payee: 'Dauerauftrag Sport', purpose: 'Dauerauftrag Sport' });
  });

  it('keeps a booking without details', () => {
    expect(parseMt940(':61:2611020102D1,5NMSC')).toEqual([
      { date: '2026-11-02', payee: '', amountCents: -150 },
    ]);
  });

  it('skips zero-amount lines and their details', () => {
    const rows = parseMt940(
      ':61:2611020102D0,00NMSC\n:86:fee waived\n:61:2611030103D1,00NMSC\n:86:Shop',
    );
    expect(rows).toEqual([
      { date: '2026-11-03', payee: 'Shop', purpose: 'Shop', amountCents: -100 },
    ]);
  });

  it('rejects text without bookings and unreadable statement lines', () => {
    expect(() => parseMt940('hello')).toThrow(StatementError);
    expect(() => parseMt940(':61:garbage')).toThrow(StatementError);
    expect(() => parseMt940(':61:9913990199D1,00NMSC')).toThrow(StatementError);
  });
});

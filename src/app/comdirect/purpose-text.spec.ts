import { joinPurpose, purposeFields } from './purpose-text';

describe('purposeFields', () => {
  it('splits marked fields on one line and drops the markers', () => {
    expect(purposeFields('01PayPal Europe 02Ihr Einkauf bei ZALANDO E03Rechnung 123')).toEqual([
      'PayPal Europe',
      'Ihr Einkauf bei ZALANDO',
      'Rechnung 123',
    ]);
  });

  it('splits marked fields on separate lines', () => {
    expect(purposeFields('01Aldi Nord\n02Karte Nr. 5\n03 Terminal 7')).toEqual([
      'Aldi Nord',
      'Karte Nr. 5',
      'Terminal 7',
    ]);
  });

  it('keeps numbers in unmarked text and splits it into lines', () => {
    expect(purposeFields('Rechnung 01 vom 5.3.\nDanke 02')).toEqual([
      'Rechnung 01 vom 5.3.',
      'Danke 02',
    ]);
  });

  it('ignores a marker that does not rise', () => {
    expect(purposeFields('02Miete 01 Wohnung')).toEqual(['Miete 01 Wohnung']);
  });

  it('is empty for empty text', () => {
    expect(purposeFields('  ')).toEqual([]);
  });
});

describe('joinPurpose', () => {
  it('joins fields into one line', () => {
    expect(joinPurpose(['Ihr Einkauf', 'Rechnung  123'])).toBe('Ihr Einkauf Rechnung 123');
  });

  it('sets mandate reference and creditor ID apart', () => {
    expect(joinPurpose(['Beitrag Mandatsref: M1 Gläubiger-ID: DE98ZZZ09999999999'])).toBe(
      'Beitrag · Mandatsref: M1 · Gläubiger-ID: DE98ZZZ09999999999',
    );
  });
});

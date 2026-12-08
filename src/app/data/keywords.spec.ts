import { Category } from './model';
import { defaultKeywords, keywordMatcher, normalizeKeyword } from './keywords';
import { defaultCategories } from './seed';

const seeded = defaultCategories();

function match(payee: string, categories: readonly Category[] = seeded): string | null {
  return keywordMatcher(defaultKeywords(categories), categories)(payee);
}

describe('defaultKeywords', () => {
  it('gives every seeded category except Other some keywords', () => {
    const keywords = defaultKeywords(seeded);
    for (const c of seeded) {
      if (c.id === 'other') expect(keywords[c.id]).toBeUndefined();
      else expect(keywords[c.id]?.length, c.name).toBeGreaterThan(5);
    }
  });

  it('keeps every keyword normalized and unique across categories', () => {
    const all = Object.values(defaultKeywords(seeded)).flat();
    expect(all.every((w) => w === normalizeKeyword(w))).toBe(true);
    expect(new Set(all).size).toBe(all.length);
  });

  it('links the user categories to the defaults by English or German name', () => {
    const mine = [
      { ...seeded[1], id: 'uuid-1', name: 'Lebensmittel' },
      { ...seeded[2], id: 'uuid-2', name: ' dining ' },
      { ...seeded[0], id: 'uuid-3', name: 'Fix costs' },
    ];
    const keywords = defaultKeywords(mine);
    expect(keywords['uuid-1']).toContain('rewe');
    expect(keywords['uuid-2']).toContain('lieferando');
    expect(keywords['uuid-3']).toBeUndefined();
  });
});

describe('defaultKeywords with duplicate names', () => {
  it('gives the defaults to the first category of that name only', () => {
    const twin = { ...seeded[1], id: 'twin' };
    const keywords = defaultKeywords([...seeded, twin]);
    expect(keywords['groceries']).toContain('rewe');
    expect(keywords['twin']).toBeUndefined();
  });
});

describe('keywordMatcher', () => {
  it('matches merchants from the task and the stored bank data', () => {
    expect(match('REWE Markt GmbH')).toBe('groceries');
    expect(match('Lidl sagt Danke')).toBe('groceries');
    expect(match('Takeaway.com Payments B.V.')).toBe('dining');
    expect(match('Google Play Apps, Dublin')).toBe('subscriptions');
  });

  it('matches a keyword in the purpose as well as in the payee', () => {
    const matcher = keywordMatcher({ groceries: ['rewe'], dining: ['lieferando'] }, [
      { id: 'groceries', name: 'Groceries' } as Category,
      { id: 'dining', name: 'Dining' } as Category,
    ]);
    expect(matcher('PayPal Europe', 'Rechnung REWE Markt')).toBe('groceries');
    expect(matcher('Lieferando', 'Bestellung')).toBe('dining');
    expect(matcher('PayPal Europe', 'Rechnung 4711')).toBeNull();
  });

  it('cuts the Comdirect field markers glued to the merchant', () => {
    expect(match('01aldi nord, damme  de  02karte nr. 4871 78xx xxxx 5643')).toBe('groceries');
    expect(match('01shell 1945, lohne  de 02karte nr. 4871')).toBe('transport');
    expect(match('01sumup *x, y  de02karte nr. 4871 03kartenzahlung 04edeka')).toBe('groceries');
  });

  it('matches whole words only', () => {
    expect(match('Pennybags Ltd')).toBeNull();
    expect(match('Realtor Immobilien')).toBeNull();
    expect(match('Hitzeschutz AG')).toBeNull();
    expect(match('Müller')).toBe('groceries');
  });

  it('matches keywords with punctuation as a phrase', () => {
    expect(match('Zahlung an 1&1 Telecom')).toBe('subscriptions');
    expect(match('E.ON Energie')).toBe('subscriptions');
    expect(match('Parkgebühr mobility+ Rechnung')).toBe('transport');
  });

  it('lets the longest matching keyword win', () => {
    expect(match('DM Apotheke Online')).toBe('health');
    expect(match('dm drogerie markt')).toBe('groceries');
    expect(match('Amazon Prime Video')).toBe('subscriptions');
    expect(match('Amazon Payments')).toBe('leisure');
  });

  it('skips keywords whose category no longer exists', () => {
    const matcher = keywordMatcher({ gone: ['rewe'], groceries: ['edeka'] }, seeded);
    expect(matcher('rewe')).toBeNull();
    expect(matcher('edeka')).toBe('groceries');
  });

  it('finds nothing in an unknown payee', () => {
    expect(match('Anna Muster')).toBeNull();
    expect(match('')).toBeNull();
  });
});

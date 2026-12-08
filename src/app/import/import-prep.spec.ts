import { Category, CategoryRule, Transaction } from '../data/model';
import { prepareImport, summaryLine } from './import-prep';

const categories: Category[] = [
  { id: 'food', name: 'Food', icon: '食', color: '#fff', monthlyLimitCents: null },
];

function tx(date: string, amountCents: number, note: string): Transaction {
  return { id: `${date}${note}`, amountCents, categoryId: 'food', date, note, source: 'manual' };
}

const rewe = { date: '2026-11-02', payee: 'REWE Markt', amountCents: -1250 };

describe('prepareImport', () => {
  it('turns debits into positive preview rows and skips credits', () => {
    const result = prepareImport(
      [rewe, { date: '2026-11-05', payee: 'Arbeitgeber', amountCents: 250000 }],
      [],
      [],
      categories,
    );
    expect(result.rows).toEqual([
      {
        date: '2026-11-02',
        payee: 'REWE Markt',
        amountCents: 1250,
        categoryId: null,
      },
    ]);
    expect(result.credits).toBe(1);
    expect(result.duplicates).toBe(0);
  });

  it('flags duplicates of existing transactions regardless of case and spacing', () => {
    const result = prepareImport(
      [rewe],
      [tx('2026-11-02', 1250, ' rewe   markt ')],
      [],
      categories,
    );
    expect(result.rows).toEqual([]);
    expect(result.duplicates).toBe(1);
  });

  it('does not treat a different date, amount or payee as a duplicate', () => {
    const existing = [tx('2026-11-03', 1250, 'REWE Markt'), tx('2026-11-02', 1251, 'REWE Markt')];
    expect(prepareImport([rewe], existing, [], categories).rows.length).toBe(1);
    expect(
      prepareImport([rewe], [tx('2026-11-02', 1250, 'Aldi')], [], categories).rows.length,
    ).toBe(1);
  });

  it('lets each existing transaction match one row only', () => {
    const twice = [rewe, rewe];
    expect(prepareImport(twice, [], [], categories).rows.length).toBe(2);
    const once = prepareImport(twice, [tx('2026-11-02', 1250, 'REWE Markt')], [], categories);
    expect([once.rows.length, once.duplicates]).toEqual([1, 1]);
    const both = prepareImport(
      twice,
      [tx('2026-11-02', 1250, 'REWE Markt'), tx('2026-11-02', 1250, 'REWE Markt')],
      [],
      categories,
    );
    expect([both.rows.length, both.duplicates]).toEqual([0, 2]);
  });

  it('applies a rule and ignores one whose category is gone', () => {
    const rules: CategoryRule[] = [
      { id: '1', field: 'payee', text: 'rewe', categoryId: 'food' },
      { id: '2', field: 'payee', text: 'aldi', categoryId: 'deleted' },
    ];
    const result = prepareImport([rewe, { ...rewe, payee: 'Aldi' }], [], rules, categories);
    expect(result.rows.map((r) => r.categoryId)).toEqual(['food', null]);
  });

  it('matches rules on the purpose and keeps it on the row', () => {
    const rules: CategoryRule[] = [
      { id: '1', field: 'purpose', text: 'miete', categoryId: 'food' },
    ];
    const row = {
      date: '2026-11-03',
      payee: 'Mueller',
      purpose: 'Miete November',
      amountCents: -5,
    };
    const result = prepareImport([row], [], rules, categories);
    expect(result.rows[0]).toMatchObject({ categoryId: 'food', purpose: 'Miete November' });
  });

  it('matches a keyword in the purpose when the payee has none', () => {
    const row = { date: '2026-11-03', payee: 'PayPal', purpose: 'REWE Einkauf', amountCents: -5 };
    const result = prepareImport([row], [], [], categories, { food: ['rewe'] });
    expect(result.rows[0].categoryId).toBe('food');
  });

  it('falls back to a keyword, and a rule wins over it', () => {
    const keywords = { food: ['rewe', 'aldi'], deleted: ['lidl'] };
    const rules: CategoryRule[] = [
      { id: '1', field: 'payee', text: 'rewe', categoryId: 'other-food' },
    ];
    const cats = [...categories, { ...categories[0], id: 'other-food' }];
    const rows = prepareImport(
      [rewe, { ...rewe, payee: 'ALDI Nord' }, { ...rewe, payee: 'Lidl' }, { ...rewe, payee: 'X' }],
      [],
      rules,
      cats,
      keywords,
    ).rows;
    expect(rows.map((r) => r.categoryId)).toEqual(['other-food', 'food', null, null]);
  });

  it('returns an empty result for an empty file', () => {
    expect(prepareImport([], [], [], categories)).toEqual({ rows: [], duplicates: 0, credits: 0 });
  });
});

describe('summaryLine', () => {
  it('formats counts and mentions credits only when present', () => {
    expect(summaryLine(38, 4, 0)).toBe('38 new · 4 duplicates skipped');
    expect(summaryLine(1, 1, 2)).toBe('1 new · 1 duplicate skipped · 2 credits skipped');
  });
});

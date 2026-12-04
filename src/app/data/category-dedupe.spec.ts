import { Category, StoreData } from './model';
import { mergeDuplicateCategories, seedIdOf } from './category-dedupe';
import { emptyGameState } from './store';

const cat = (id: string, name: string, monthlyLimitCents: number | null = null): Category => ({
  id,
  name,
  icon: 'more',
  color: '#fff',
  monthlyLimitCents,
  variable: true,
});

function data(categories: Category[]): StoreData {
  return {
    version: 1,
    categories,
    transactions: [
      {
        id: 't1',
        amountCents: 100,
        categoryId: 'b',
        date: '2026-12-01',
        note: '',
        source: 'manual',
      },
    ],
    recurring: [],
    game: emptyGameState(),
    settings: { monthlyBudgetCents: 0, theme: 'dark', language: 'de' },
    categoryRules: [{ id: 'r1', field: 'payee', text: 'x', categoryId: 'b' }],
    categoryKeywords: { a: ['one'], b: ['two', 'one'] },
  };
}

describe('mergeDuplicateCategories', () => {
  it('recognises English and German seed names', () => {
    expect(seedIdOf({ name: ' Other ' })).toBe('other');
    expect(seedIdOf({ name: 'sonstiges' })).toBe('other');
    expect(seedIdOf({ name: 'Pets' })).toBeNull();
  });

  it('collapses an English and a German twin into the lowest id with the German name', () => {
    const merged = mergeDuplicateCategories(
      data([cat('b', 'Other', 5000), cat('a', 'Sonstiges'), cat('c', 'Pets')]),
    );
    expect(merged.categories.map((c) => [c.id, c.name, c.monthlyLimitCents])).toEqual([
      ['a', 'Sonstiges', 5000],
      ['c', 'Pets', null],
    ]);
    expect(merged.transactions[0].categoryId).toBe('a');
    expect(merged.categoryRules?.[0].categoryId).toBe('a');
    expect(merged.categoryKeywords).toEqual({ a: ['one', 'two'] });
  });

  it('returns the same object when there are no twins', () => {
    const input = data([cat('a', 'Sonstiges'), cat('b', 'Rent')]);
    expect(mergeDuplicateCategories(input)).toBe(input);
  });
});

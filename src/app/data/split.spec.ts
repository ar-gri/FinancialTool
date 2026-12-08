import { describe, expect, it } from 'vitest';
import { Transaction } from './model';
import { isValidSplit, partsOf, primaryCategoryOf, splitRemainder, touchesCategory } from './split';

const tx = (over: Partial<Transaction> = {}): Transaction => ({
  id: 't1',
  amountCents: 1000,
  categoryId: 'food',
  date: '2026-12-01',
  note: '',
  source: 'manual',
  ...over,
});

describe('isValidSplit', () => {
  it('accepts parts that add up to the total', () => {
    expect(
      isValidSplit(1000, [
        { categoryId: 'food', amountCents: 700 },
        { categoryId: 'home', amountCents: 300 },
      ]),
    ).toBe(true);
  });

  it('rejects parts that fall short of or exceed the total', () => {
    const parts = (a: number, b: number) => [
      { categoryId: 'food', amountCents: a },
      { categoryId: 'home', amountCents: b },
    ];
    expect(isValidSplit(1000, parts(700, 299))).toBe(false);
    expect(isValidSplit(1000, parts(700, 301))).toBe(false);
  });

  it('needs at least two parts', () => {
    expect(isValidSplit(1000, [{ categoryId: 'food', amountCents: 1000 }])).toBe(false);
    expect(isValidSplit(1000, [])).toBe(false);
  });

  it('rejects zero, negative and fractional parts even when the sum matches', () => {
    const two = (a: number, b: number) => [
      { categoryId: 'food', amountCents: a },
      { categoryId: 'home', amountCents: b },
    ];
    expect(isValidSplit(1000, two(1000, 0))).toBe(false);
    expect(isValidSplit(1000, two(1200, -200))).toBe(false);
    expect(isValidSplit(1000, two(500.5, 499.5))).toBe(false);
  });
});

describe('splitRemainder', () => {
  it('is what is still to assign, negative when over', () => {
    expect(splitRemainder(1000, [{ amountCents: 600 }])).toBe(400);
    expect(splitRemainder(1000, [{ amountCents: 600 }, { amountCents: 500 }])).toBe(-100);
  });
});

describe('partsOf', () => {
  it('returns one part for a plain expense', () => {
    expect(partsOf(tx())).toEqual([{ categoryId: 'food', amountCents: 1000 }]);
  });

  it('returns the split when it adds up', () => {
    const splits = [
      { categoryId: 'food', amountCents: 700 },
      { categoryId: 'home', amountCents: 300 },
    ];
    expect(partsOf(tx({ splits }))).toEqual(splits);
  });

  it('ignores a split that no longer adds up', () => {
    const splits = [
      { categoryId: 'food', amountCents: 700 },
      { categoryId: 'home', amountCents: 300 },
    ];
    expect(partsOf(tx({ amountCents: 1200, splits }))).toEqual([
      { categoryId: 'food', amountCents: 1200 },
    ]);
  });
});

describe('primaryCategoryOf', () => {
  it('picks the largest part, the first on a tie', () => {
    expect(
      primaryCategoryOf([
        { categoryId: 'a', amountCents: 100 },
        { categoryId: 'b', amountCents: 300 },
        { categoryId: 'c', amountCents: 300 },
      ]),
    ).toBe('b');
  });
});

describe('touchesCategory', () => {
  it('is true for any part of a split', () => {
    const t = tx({
      splits: [
        { categoryId: 'food', amountCents: 700 },
        { categoryId: 'home', amountCents: 300 },
      ],
    });
    expect(touchesCategory(t, 'home')).toBe(true);
    expect(touchesCategory(t, 'fun')).toBe(false);
  });
});

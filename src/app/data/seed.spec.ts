import { defaultCategories } from './seed';

describe('defaultCategories', () => {
  it('marks only rent and subscriptions as fixed costs', () => {
    const fixed = defaultCategories()
      .filter((c) => c.variable === false)
      .map((c) => c.id);
    expect(fixed).toEqual(['rent', 'subscriptions']);
    expect(defaultCategories().every((c) => c.variable !== undefined)).toBe(true);
  });

  it('has no pocket money category, so transactions cannot be filed under it', () => {
    expect(defaultCategories().some((c) => /pocket|taschengeld/i.test(c.name + c.id))).toBe(false);
  });
});

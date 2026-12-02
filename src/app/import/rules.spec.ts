import { CategoryRule } from '../data/model';
import { applyRules, offerFor, ruleMatches, rulesFromLegacy } from './rules';

function rule(text: string, categoryId: string, field: CategoryRule['field'] = 'payee') {
  return { id: text + categoryId, field, text, categoryId };
}

const known = new Set(['food', 'fun', 'misc']);

describe('ruleMatches', () => {
  it('ignores case and repeated whitespace', () => {
    expect(ruleMatches(rule('rewe', 'food'), { payee: 'REWE   Markt' })).toBe(true);
    expect(ruleMatches(rule('REWE  markt', 'food'), { payee: 'rewe markt 123' })).toBe(true);
  });

  it('looks only at the field the rule names', () => {
    const target = { payee: 'Shop', purpose: 'Rechnung REWE' };
    expect(ruleMatches(rule('rewe', 'food', 'payee'), target)).toBe(false);
    expect(ruleMatches(rule('rewe', 'food', 'purpose'), target)).toBe(true);
    expect(ruleMatches(rule('shop', 'food', 'any'), target)).toBe(true);
    expect(ruleMatches(rule('rewe', 'food', 'any'), target)).toBe(true);
  });

  it('never matches an empty rule text or a missing purpose', () => {
    expect(ruleMatches(rule('  ', 'food', 'any'), { payee: 'x' })).toBe(false);
    expect(ruleMatches(rule('x', 'food', 'purpose'), { payee: 'x' })).toBe(false);
  });
});

describe('applyRules', () => {
  it('lets the first matching rule win', () => {
    const rules = [rule('rewe', 'food'), rule('re', 'misc')];
    expect(applyRules(rules, { payee: 'REWE' }, known)).toBe('food');
    expect(applyRules([...rules].reverse(), { payee: 'REWE' }, known)).toBe('misc');
  });

  it('falls through to a later rule when the category of the first is gone', () => {
    const rules = [rule('rewe', 'deleted'), rule('rewe', 'food')];
    expect(applyRules(rules, { payee: 'REWE' }, known)).toBe('food');
  });

  it('returns null without a match', () => {
    expect(applyRules([rule('aldi', 'food')], { payee: 'REWE' }, known)).toBeNull();
    expect(applyRules([], { payee: 'REWE' }, known)).toBeNull();
  });
});

describe('rulesFromLegacy', () => {
  it('makes payee rules, longest text first', () => {
    const rules = rulesFromLegacy({ rewe: 'a', 'rewe markt': 'b' });
    expect(rules.map((r) => [r.field, r.text, r.categoryId])).toEqual([
      ['payee', 'rewe markt', 'b'],
      ['payee', 'rewe', 'a'],
    ]);
    expect(new Set(rules.map((r) => r.id)).size).toBe(2);
  });
});

describe('offerFor', () => {
  const rules = [rule('rewe', 'food'), rule('shell', 'misc')];

  it('offers a new payee rule when no rule matches', () => {
    expect(offerFor(rules, { payee: ' Aldi ' }, 'fun', known)).toEqual({
      ruleId: null,
      text: 'Aldi',
      categoryId: 'fun',
    });
  });

  it('offers to change the matching rule to the new category', () => {
    expect(offerFor(rules, { payee: 'REWE' }, 'fun', known)).toEqual({
      ruleId: 'rewefood',
      text: 'rewe',
      categoryId: 'fun',
    });
  });

  it('offers nothing when the rule already gives the category or there is no payee', () => {
    expect(offerFor(rules, { payee: 'REWE' }, 'food', known)).toBeNull();
    expect(offerFor(rules, { payee: '  ' }, 'fun', known)).toBeNull();
  });
});

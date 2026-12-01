import { Category, StoreData, Transaction } from './model';
import { emptyData } from './store';
import { planImport } from './transfer-plan';

const cat = (id: string, name: string): Category => ({
  id,
  name,
  icon: 'x',
  color: '#000',
  monthlyLimitCents: null,
});
const tx = (id: string, categoryId: string, extra: Partial<Transaction> = {}): Transaction => ({
  id,
  amountCents: 100,
  categoryId,
  date: '2026-12-01',
  note: '',
  source: 'manual',
  ...extra,
});
const data = (over: Partial<StoreData>): StoreData => ({ ...emptyData(), ...over });
const row = (plan: ReturnType<typeof planImport>, kind: string) =>
  plan.rows.find((r) => r.kind === kind)!;

describe('planImport merge', () => {
  it('adds only records the device lacks and keeps its own game and settings', () => {
    const current = data({
      categories: [cat('food', 'Food')],
      transactions: [tx('a', 'food')],
      settings: { monthlyBudgetCents: 500 },
    });
    const incoming = data({
      categories: [cat('food', 'Food')],
      transactions: [tx('a', 'food'), tx('b', 'food', { receipt: 'receipts/b.png' })],
      settings: { monthlyBudgetCents: 900 },
    });
    const plan = planImport(current, incoming, 'merge');
    expect(plan.data.transactions.map((t) => t.id)).toEqual(['a', 'b']);
    expect(plan.importedTransactionIds).toEqual(['b']);
    expect(plan.data.settings.monthlyBudgetCents).toBe(500);
    expect(row(plan, 'transactions')).toEqual({
      kind: 'transactions',
      added: 1,
      removed: 0,
      skipped: 1,
    });
    expect(row(plan, 'categories')).toMatchObject({ added: 0, skipped: 1 });
  });

  it('does not touch the input data', () => {
    const current = data({ transactions: [tx('a', 'food')] });
    const snapshot = JSON.stringify(current);
    planImport(current, data({ transactions: [tx('b', 'food')] }), 'merge');
    expect(JSON.stringify(current)).toBe(snapshot);
  });

  it('maps a category with the same name to the device category', () => {
    const current = data({ categories: [cat('c1', 'Food')] });
    const incoming = data({
      categories: [cat('c2', ' food '), cat('c3', 'Fun')],
      transactions: [tx('t', 'c2'), tx('u', 'c3')],
      importRules: { shop: 'c2' },
    });
    const plan = planImport(current, incoming, 'merge');
    expect(plan.data.categories.map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(plan.data.transactions.map((t) => t.categoryId)).toEqual(['c1', 'c3']);
    expect(plan.data.importRules).toEqual({ shop: 'c1' });
  });

  it('skips a transaction with a known bank reference under another id', () => {
    const current = data({ transactions: [tx('a', 'food', { externalId: 'R1' })] });
    const incoming = data({ transactions: [tx('z', 'food', { externalId: 'R1' })] });
    const plan = planImport(current, incoming, 'merge');
    expect(plan.data.transactions).toHaveLength(1);
    expect(row(plan, 'transactions').skipped).toBe(1);
  });

  it('keeps the device import rule when both have one', () => {
    const current = data({ importRules: { shop: 'a' } });
    const incoming = data({ importRules: { shop: 'b', cafe: 'b' } });
    expect(planImport(current, incoming, 'merge').data.importRules).toEqual({
      shop: 'a',
      cafe: 'b',
    });
  });

  it('merges keywords without taking a word another category already has', () => {
    const current = data({ categoryKeywords: { a: ['lidl'], b: ['rewe'] } });
    const incoming = data({ categoryKeywords: { a: ['rewe', 'aldi', 'LIDL'] } });
    expect(planImport(current, incoming, 'merge').data.categoryKeywords).toEqual({
      a: ['lidl', 'aldi'],
      b: ['rewe'],
    });
  });

  it('unions dismissed bank references', () => {
    const current = data({ dismissedBankRefs: ['x'] });
    const incoming = data({ dismissedBankRefs: ['x', 'y'] });
    expect(planImport(current, incoming, 'merge').data.dismissedBankRefs).toEqual(['x', 'y']);
  });

  it('changes nothing when the file holds nothing new', () => {
    const same = data({ categories: [cat('a', 'A')], transactions: [tx('t', 'a')] });
    const plan = planImport(same, same, 'merge');
    expect(plan.rows.every((r) => r.added === 0)).toBe(true);
    expect(plan.data.transactions).toEqual(same.transactions);
  });
});

describe('planImport replace', () => {
  it('takes the file whole and counts what goes and what comes', () => {
    const current = data({ transactions: [tx('a', 'food'), tx('b', 'food')] });
    const incoming = data({ transactions: [tx('c', 'food')], settings: { monthlyBudgetCents: 9 } });
    const plan = planImport(current, incoming, 'replace');
    expect(plan.data).toBe(incoming);
    expect(plan.importedTransactionIds).toEqual(['c']);
    expect(row(plan, 'transactions')).toEqual({
      kind: 'transactions',
      added: 1,
      removed: 2,
      skipped: 0,
    });
  });
});

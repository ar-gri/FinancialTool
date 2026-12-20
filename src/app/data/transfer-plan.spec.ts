import { Category, StoreData, Transaction, RuleField } from './model';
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

  it('maps the categories of the parts of a split like the transaction itself', () => {
    const current = data({ categories: [cat('c1', 'Food')] });
    const incoming = data({
      categories: [cat('c2', 'Food'), cat('c3', 'Fun')],
      transactions: [
        tx('a', 'c2', {
          amountCents: 1000,
          splits: [
            { categoryId: 'c2', amountCents: 600 },
            { categoryId: 'c3', amountCents: 400 },
          ],
        }),
      ],
    });
    const [added] = planImport(current, incoming, 'merge').data.transactions;
    expect(added.categoryId).toBe('c1');
    expect(added.splits).toEqual([
      { categoryId: 'c1', amountCents: 600 },
      { categoryId: 'c3', amountCents: 400 },
    ]);
  });

  it('maps a category with the same name to the device category', () => {
    const current = data({ categories: [cat('c1', 'Food')] });
    const incoming = data({
      categories: [cat('c2', ' food '), cat('c3', 'Fun')],
      transactions: [tx('t', 'c2'), tx('u', 'c3')],
      categoryRules: [{ id: 'r1', field: 'payee', text: 'shop', categoryId: 'c2' }],
    });
    const plan = planImport(current, incoming, 'merge');
    expect(plan.data.categories.map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(plan.data.transactions.map((t) => t.categoryId)).toEqual(['c1', 'c3']);
    expect(plan.data.categoryRules?.map((r) => [r.text, r.categoryId])).toEqual([['shop', 'c1']]);
  });

  it('skips a transaction with a known bank reference under another id', () => {
    const current = data({ transactions: [tx('a', 'food', { externalId: 'R1' })] });
    const incoming = data({ transactions: [tx('z', 'food', { externalId: 'R1' })] });
    const plan = planImport(current, incoming, 'merge');
    expect(plan.data.transactions).toHaveLength(1);
    expect(row(plan, 'transactions').skipped).toBe(1);
  });

  it('keeps the device rules first and adds only new incoming rules', () => {
    const rule = (id: string, text: string, categoryId: string, field: RuleField = 'payee') => ({
      id,
      field,
      text,
      categoryId,
    });
    const current = data({ categoryRules: [rule('1', 'shop', 'a')] });
    const incoming = data({
      categoryRules: [
        rule('2', 'SHOP', 'b'),
        rule('3', 'cafe', 'b'),
        rule('4', 'shop', 'b', 'any'),
      ],
    });
    const merged = planImport(current, incoming, 'merge').data.categoryRules!;
    expect(merged.map((r) => [r.field, r.text, r.categoryId])).toEqual([
      ['payee', 'shop', 'a'],
      ['payee', 'cafe', 'b'],
    ]);
    expect(merged[0].id).toBe('1');
  });

  it('converts legacy import rules of the incoming file', () => {
    const merged = planImport(data({}), data({ importRules: { shop: 'b' } }), 'merge').data
      .categoryRules!;
    expect(merged.map((r) => [r.field, r.text, r.categoryId])).toEqual([['any', 'shop', 'b']]);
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

  it('unions dismissed recurring proposals', () => {
    const current = data({ dismissedRecurring: ['netflix'] });
    const incoming = data({ dismissedRecurring: ['netflix', 'adac'] });
    expect(planImport(current, incoming, 'merge').data.dismissedRecurring).toEqual([
      'netflix',
      'adac',
    ]);
  });

  it('adds forecast months the device lacks and keeps its own curve of a month both have', () => {
    const current = data({ forecasts: { '2026-11': [1, 2] } });
    const incoming = data({ forecasts: { '2026-10': [5, 6], '2026-11': [9, 9] } });
    expect(planImport(current, incoming, 'merge').data.forecasts).toEqual({
      '2026-10': [5, 6],
      '2026-11': [1, 2],
    });
  });

  it('takes the forecasts of the file whole on replace', () => {
    const incoming = data({ forecasts: { '2026-10': [5, 6] } });
    expect(planImport(data({}), incoming, 'replace').data.forecasts).toEqual({ '2026-10': [5, 6] });
  });

  it('drops forecast months that are not lists of finite numbers, on merge and replace', () => {
    const broken = {
      '2026-10': [1, 2],
      '2026-09': 'oops',
      '2026-08': [1, null],
    } as unknown as Record<string, number[]>;
    const incoming = data({ forecasts: broken });
    for (const mode of ['merge', 'replace'] as const) {
      expect(planImport(data({}), incoming, mode).data.forecasts).toEqual({ '2026-10': [1, 2] });
    }
  });

  it('adds reflections of months the device lacks and keeps its own of a month both have', () => {
    const mine = {
      id: '2026-10',
      status: 'done' as const,
      nextGoal: 'mine',
      updatedAt: '2026-11-01',
    };
    const theirs = { ...mine, nextGoal: 'theirs' };
    const other = { id: '2026-09', status: 'skipped' as const, updatedAt: '2026-10-01' };
    const plan = planImport(
      data({ reflections: [mine] }),
      data({ reflections: [theirs, other] }),
      'merge',
    );
    expect(plan.data.reflections).toEqual([mine, other]);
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

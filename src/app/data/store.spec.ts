import { monthKeyOf } from './month';
import { TestBed } from '@angular/core/testing';
import { StoreData } from './model';
import { limitInMonth } from './selectors';
import { defaultCategories } from './seed';
import { seedData } from './test-data';
import { createLocalStorageBridge, STORAGE, StorageBridge } from './storage';
import { emptyData, normalizePayee, Store } from './store';

/** Stored data with the recommended categories, for tests that need some to exist. */
function withCategories(): StoreData {
  return { ...emptyData(), categories: defaultCategories() };
}

function setup(stored: StoreData | null) {
  const saved: StoreData[] = [];
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: (data) => {
      saved.push(data);
      return Promise.resolve();
    },
  };
  TestBed.configureTestingModule({
    providers: [{ provide: STORAGE, useValue: bridge }],
  });
  return { store: TestBed.inject(Store), saved };
}

describe('Store', () => {
  describe('selected month', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-26T12:00:00'));
    });
    afterEach(() => vi.useRealTimers());

    it('starts at the current month and steps back and forward', () => {
      const { store } = setup(withCategories());
      expect(store.selectedMonth()).toBe('2026-11');
      store.stepMonth(-1);
      expect(store.selectedMonth()).toBe('2026-10');
      store.stepMonth(3);
      expect(store.selectedMonth()).toBe('2027-01');
    });

    it('jumps straight to any month', () => {
      const { store } = setup(null);
      store.selectMonth('2025-03');
      expect(store.selectedMonth()).toBe('2025-03');
    });

    it('rolls over year boundaries in both directions', () => {
      const { store } = setup(withCategories());
      store.stepMonth(1);
      store.stepMonth(1);
      expect(store.selectedMonth()).toBe('2027-01');
      store.stepMonth(-1);
      expect(store.selectedMonth()).toBe('2026-12');
      store.stepMonth(-11);
      expect(store.selectedMonth()).toBe('2026-01');
      store.stepMonth(-1);
      expect(store.selectedMonth()).toBe('2025-12');
    });
  });

  it('reports loading from the start of init until the data is in', async () => {
    const { store } = setup(emptyData());
    expect(store.loading()).toBe(false);
    const pending = store.init();
    expect(store.loading()).toBe(true);
    await pending;
    expect(store.loading()).toBe(false);
  });

  it('keeps the categories of stored data as they are', async () => {
    const stored = { ...emptyData(), categories: defaultCategories().slice(0, 2) };
    const { store } = setup(stored);
    await store.init();
    expect(store.categories()).toEqual(stored.categories);
  });

  it('starts without categories and persists that when nothing is stored', async () => {
    const { store, saved } = setup(null);
    await store.init();
    TestBed.tick();
    expect(store.data()).toEqual(emptyData());
    expect(store.categories()).toEqual([]);
    expect(store.transactions()).toEqual([]);
    expect(saved.length).toBe(1);
  });

  it('does not save while saving is paused and saves the latest data on resume', async () => {
    const { store, saved } = setup(emptyData());
    await store.init();
    TestBed.tick();
    store.pauseSaving();
    store.update((d) => ({ ...d, settings: { ...d.settings, monthlyBudgetCents: 5 } }));
    TestBed.tick();
    expect(saved).toEqual([]);
    store.resumeSaving();
    TestBed.tick();
    expect(saved.length).toBe(1);
    expect(saved[0].settings.monthlyBudgetCents).toBe(5);
  });

  it('empties the data, returns to the current month and saves the empty data once on reset', async () => {
    const { store, saved } = setup({ ...emptyData(), settings: { monthlyBudgetCents: 9 } });
    await store.init();
    TestBed.tick();
    store.stepMonth(-3);
    store.pauseSaving();
    store.reset();
    TestBed.tick();
    expect(store.data()).toEqual(emptyData());
    expect(store.selectedMonth()).toBe(monthKeyOf(new Date()));
    expect(saved).toEqual([emptyData()]);
  });

  it('exposes stored data as signals without writing it back', async () => {
    const stored = { ...emptyData(), settings: { monthlyBudgetCents: 240000 } };
    const { store, saved } = setup(stored);
    await store.init();
    TestBed.tick();
    expect(store.settings().monthlyBudgetCents).toBe(240000);
    expect(saved).toEqual([]);
  });

  it('fills game fields missing in files saved before quests and badges', async () => {
    const old = structuredClone(emptyData()) as unknown as { game: Record<string, unknown> };
    delete old.game['completedQuests'];
    delete old.game['badges'];
    const { store, saved } = setup(old as unknown as StoreData);
    await store.init();
    TestBed.tick();
    expect(store.game().completedQuests).toEqual([]);
    expect(store.game().badges).toEqual([]);
    expect(saved).toEqual([]);
  });

  it('persists once after a burst of updates', async () => {
    const { store, saved } = setup(withCategories());
    await store.init();
    for (const cents of [100, 200, 300]) {
      store.update((d) => ({ ...d, settings: { monthlyBudgetCents: cents } }));
    }
    TestBed.tick();
    expect(saved.length).toBe(1);
    expect(saved[0].settings.monthlyBudgetCents).toBe(300);
  });

  it('does not save changes made before init finished', async () => {
    const { store, saved } = setup(withCategories());
    store.update((d) => ({ ...d, settings: { monthlyBudgetCents: 5 } }));
    TestBed.tick();
    expect(saved).toEqual([]);
  });
});

describe('Store load failure', () => {
  it('starts empty and does not save over the unreadable file', async () => {
    const saved: StoreData[] = [];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: STORAGE,
          useValue: {
            load: () => Promise.reject(new Error('EACCES')),
            save: (d: StoreData) => (saved.push(d), Promise.resolve()),
          } satisfies StorageBridge,
        },
      ],
    });
    const store = TestBed.inject(Store);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await store.init();
    store.update((d) => ({ ...d, settings: { monthlyBudgetCents: 1 } }));
    TestBed.tick();
    expect(saved).toEqual([]);
  });
});

describe('Store.toggleItem', () => {
  function owning(...ids: string[]): StoreData {
    const data = emptyData();
    return { ...data, game: { ...data.game, ownedItems: ids } };
  }

  it('equips an owned item and saves it', async () => {
    const { store, saved } = setup(owning('glasses'));
    await store.init();
    store.toggleItem('glasses');
    TestBed.tick();
    expect(store.game().equipped.face).toBe('glasses');
    expect(saved.at(-1)?.game.equipped.face).toBe('glasses');
  });

  it('takes the item off when it is toggled again', async () => {
    const { store } = setup(owning('glasses'));
    await store.init();
    store.toggleItem('glasses');
    store.toggleItem('glasses');
    expect(store.game().equipped.face).toBeNull();
  });

  it('does nothing and saves nothing for an item that is not owned', async () => {
    const { store, saved } = setup(owning('glasses'));
    await store.init();
    TestBed.tick();
    store.toggleItem('crown');
    TestBed.tick();
    expect(store.game().equipped).toEqual({ head: null, face: null, neck: null, body: null });
    expect(saved).toEqual([]);
  });
});

describe('Store categories', () => {
  async function seeded() {
    const ctx = setup(seedData());
    await ctx.store.init();
    return ctx.store;
  }

  it('adds a category with a new id and no limit', async () => {
    const store = await seeded();
    const id = store.addCategory({ name: '  Pets ', icon: '猫', color: '#fff' });
    expect(id).toBeTruthy();
    const added = store.categories().at(-1)!;
    expect(added).toEqual({ id, name: 'Pets', icon: '猫', color: '#fff', monthlyLimitCents: null });
    expect(store.categories().filter((c) => c.id === id).length).toBe(1);
  });

  it('sets, replaces and removes a category limit', async () => {
    const store = await seeded();
    const limit = () => store.categories().find((c) => c.id === 'groceries')!.monthlyLimitCents;
    expect(store.setCategoryLimit('groceries', 12345)).toBe(true);
    expect(limit()).toBe(12345);
    expect(store.setCategoryLimit('groceries', null)).toBe(true);
    expect(limit()).toBeNull();
  });

  it('applies a limit change from the given month on and keeps earlier months', async () => {
    const store = await seeded();
    const groceries = () => store.categories().find((c) => c.id === 'groceries')!;
    const before = groceries().monthlyLimitCents;
    expect(store.setCategoryLimit('groceries', 20000, '2026-10')).toBe(true);
    expect(store.setCategoryLimit('groceries', 30000, '2026-12')).toBe(true);
    expect(limitInMonth(groceries(), '2026-09')).toBe(before);
    expect(limitInMonth(groceries(), '2026-10')).toBe(20000);
    expect(limitInMonth(groceries(), '2026-11')).toBe(20000);
    expect(limitInMonth(groceries(), '2026-12')).toBe(30000);
    expect(limitInMonth(groceries(), '2027-03')).toBe(30000);
  });

  it('rejects an unknown id and limits that are not positive whole cents', async () => {
    const store = await seeded();
    const before = store.categories();
    expect(store.setCategoryLimit('nope', 100)).toBe(false);
    expect(store.setCategoryLimit('groceries', 0)).toBe(false);
    expect(store.setCategoryLimit('groceries', -5)).toBe(false);
    expect(store.setCategoryLimit('groceries', 10.5)).toBe(false);
    expect(store.categories()).toBe(before);
  });

  it('toggles rollover and rejects an unknown id', async () => {
    const store = await seeded();
    const rollover = () => store.categories().find((c) => c.id === 'groceries')!.rollover;
    expect(store.setCategoryRollover('groceries', true)).toBe(true);
    expect(rollover()).toBe(true);
    expect(store.setCategoryRollover('groceries', false)).toBe(true);
    expect(rollover()).toBe(false);
    expect(store.setCategoryRollover('nope', true)).toBe(false);
  });

  it('sets the cost type, pause, warning share and carry reset, rejecting bad input', async () => {
    const store = await seeded();
    const groceries = () => store.categories().find((c) => c.id === 'groceries')!;
    expect(store.setCategoryVariable('groceries', false)).toBe(true);
    expect(groceries().variable).toBe(false);
    expect(store.setCategoryPaused('groceries', true)).toBe(true);
    expect(groceries().paused).toBe(true);
    expect(store.setCategoryWarningPercent('groceries', 65)).toBe(true);
    expect(groceries().warningPercent).toBe(65);
    expect(store.setCategoryWarningPercent('groceries', null)).toBe(true);
    expect(groceries().warningPercent).toBeUndefined();
    expect(store.resetCategoryRollover('groceries', '2026-11')).toBe(true);
    expect(groceries().rolloverResetMonth).toBe('2026-11');

    const before = store.categories();
    for (const bad of [49, 100, 70.5, 0]) {
      expect(store.setCategoryWarningPercent('groceries', bad)).toBe(false);
    }
    expect(store.setCategoryVariable('nope', true)).toBe(false);
    expect(store.setCategoryPaused('nope', true)).toBe(false);
    expect(store.resetCategoryRollover('nope', '2026-11')).toBe(false);
    expect(store.categories()).toBe(before);
  });

  it('rejects a blank name when adding or updating', async () => {
    const store = await seeded();
    const before = store.data();
    expect(store.addCategory({ name: '   ', icon: '猫', color: '#fff' })).toBeNull();
    expect(store.updateCategory('rent', { name: '', icon: '家', color: '#fff' })).toBe(false);
    expect(store.data()).toBe(before);
  });

  it('update keeps id and monthly limit', async () => {
    const store = await seeded();
    const limit = store.categories().find((c) => c.id === 'rent')!.monthlyLimitCents;
    expect(store.updateCategory('rent', { name: 'Home', icon: '花', color: '#000' })).toBe(true);
    expect(store.categories().find((c) => c.id === 'rent')).toEqual({
      id: 'rent',
      name: 'Home',
      icon: '花',
      color: '#000',
      monthlyLimitCents: limit,
      variable: false,
    });
  });

  it('update of an unknown id changes nothing', async () => {
    const store = await seeded();
    expect(store.updateCategory('nope', { name: 'x', icon: 'x', color: 'x' })).toBe(false);
  });

  it('delete moves transactions of all months and recurring items', async () => {
    const store = await seeded();
    store.update((d) => ({
      ...d,
      transactions: [
        ...d.transactions,
        {
          id: 'old',
          amountCents: 100,
          categoryId: 'health',
          date: '2026-01-05',
          note: '',
          source: 'manual',
        },
      ],
    }));
    const before = store.transactions().filter((t) => t.categoryId === 'health').length;
    const dining = store.transactions().filter((t) => t.categoryId === 'dining').length;
    expect(store.deleteCategory('health', 'dining')).toBe(true);
    expect(store.categories().some((c) => c.id === 'health')).toBe(false);
    expect(store.transactions().filter((t) => t.categoryId === 'dining').length).toBe(
      dining + before,
    );
    expect(store.transactions().some((t) => t.categoryId === 'health')).toBe(false);
    expect(store.recurring().some((r) => r.categoryId === 'health')).toBe(false);
    expect(store.recurring().some((r) => r.id === 'rec-health' && r.categoryId === 'dining')).toBe(
      true,
    );
  });

  it('delete without references needs no target', async () => {
    const store = await seeded();
    const id = store.addCategory({ name: 'Empty', icon: '花', color: '#fff' })!;
    expect(store.deleteCategory(id)).toBe(true);
    expect(store.categories().some((c) => c.id === id)).toBe(false);
  });

  it('delete with references requires a valid target other than itself', async () => {
    const store = await seeded();
    const before = store.data();
    expect(store.deleteCategory('rent')).toBe(false);
    expect(store.deleteCategory('rent', 'rent')).toBe(false);
    expect(store.deleteCategory('rent', 'nope')).toBe(false);
    expect(store.data()).toBe(before);
  });

  it('never deletes the last category', async () => {
    const store = await seeded();
    store.update((d) => ({
      ...d,
      categories: d.categories.slice(0, 1),
      transactions: [],
      recurring: [],
    }));
    const only = store.categories()[0].id;
    expect(store.deleteCategory(only)).toBe(false);
    expect(store.categories().length).toBe(1);
  });
});

describe('Store.addTransaction', () => {
  async function ready() {
    const { store, saved } = setup(withCategories());
    await store.init();
    TestBed.tick();
    return { store, saved, categoryId: store.categories()[0].id };
  }

  it('appends a manual transaction and persists it', async () => {
    const { store, saved, categoryId } = await ready();
    const id = store.addTransaction({
      amountCents: 1250,
      categoryId,
      date: '2026-11-26',
      note: '  Lunch ',
    });
    TestBed.tick();
    expect(store.transactions()).toEqual([
      { id, amountCents: 1250, categoryId, date: '2026-11-26', note: 'Lunch', source: 'manual' },
    ]);
    expect(saved.at(-1)?.transactions.length).toBe(1);
  });

  it('keeps the receipt path', async () => {
    const { store, categoryId } = await ready();
    store.addTransaction({
      amountCents: 100,
      categoryId,
      date: '2026-11-26',
      note: '',
      receipt: 'receipts/a.png',
    });
    expect(store.transactions()[0].receipt).toBe('receipts/a.png');
  });

  it('rejects non-positive or fractional amounts and unknown categories', async () => {
    const { store, categoryId } = await ready();
    const base = { categoryId, date: '2026-11-26', note: '' };
    expect(store.addTransaction({ ...base, amountCents: 0 })).toBeNull();
    expect(store.addTransaction({ ...base, amountCents: -5 })).toBeNull();
    expect(store.addTransaction({ ...base, amountCents: 1.5 })).toBeNull();
    expect(store.addTransaction({ ...base, amountCents: 100, categoryId: 'nope' })).toBeNull();
    expect(store.transactions()).toEqual([]);
  });
});

describe('Store.importTransactions', () => {
  async function ready() {
    const { store } = setup(withCategories());
    await store.init();
    const [a, b] = store.categories();
    return { store, a: a.id, b: b.id };
  }

  it('adds all valid rows in one update as imported expenses', async () => {
    const { store, a, b } = await ready();
    let updates = 0;
    const original = store.update.bind(store);
    store.update = (recipe) => {
      updates++;
      original(recipe);
    };
    const added = store.importTransactions([
      { amountCents: 500, categoryId: a, date: '2026-11-01', payee: ' REWE ' },
      { amountCents: 900, categoryId: b, date: '2026-11-02', payee: 'Shell' },
      { amountCents: -1, categoryId: b, date: '2026-11-02', payee: 'Bad' },
      {
        amountCents: 100,
        categoryId: 'nope',
        date: '2026-11-02',
        payee: 'Bad',
      },
    ]);
    expect(added).toBe(2);
    expect(updates).toBe(1);
    expect(store.transactions().map((t) => [t.note, t.source])).toEqual([
      ['REWE', 'import'],
      ['Shell', 'import'],
    ]);
  });

  it('learns no rule from an import', async () => {
    const { store, a } = await ready();
    store.importTransactions([
      { amountCents: 500, categoryId: a, date: '2026-11-01', payee: 'REWE  Markt' },
    ]);
    expect(store.categoryRules()).toEqual([]);
    expect(normalizePayee('  REWE   Markt ')).toBe('rewe markt');
  });

  it('adds nothing and keeps the data when no row is valid', async () => {
    const { store } = await ready();
    const before = store.data();
    expect(store.importTransactions([])).toBe(0);
    expect(store.data()).toBe(before);
  });

  it('drops rules of a deleted category', async () => {
    const { store, a, b } = await ready();
    store.addRule({ field: 'payee', text: 'rewe', categoryId: a });
    store.addRule({ field: 'payee', text: 'shell', categoryId: b });
    expect(store.deleteCategory(a, b)).toBe(true);
    expect(store.categoryRules().map((r) => r.text)).toEqual(['shell']);
  });
});

describe('Store category rules', () => {
  async function ready() {
    const { store } = setup({
      ...emptyData(),
      categories: [
        { id: 'a', name: 'A', icon: 'a', color: '#fff', monthlyLimitCents: null },
        { id: 'b', name: 'B', icon: 'b', color: '#fff', monthlyLimitCents: null },
      ],
    });
    await store.init();
    return store;
  }

  it('adds rules in order, trimming the text and refusing invalid ones', async () => {
    const store = await ready();
    expect(store.addRule({ field: 'payee', text: '  REWE ', categoryId: 'a' })).not.toBeNull();
    expect(store.addRule({ field: 'any', text: 'Shell', categoryId: 'b' })).not.toBeNull();
    expect(store.addRule({ field: 'payee', text: '  ', categoryId: 'a' })).toBeNull();
    expect(store.addRule({ field: 'payee', text: 'x', categoryId: 'nope' })).toBeNull();
    expect(store.categoryRules().map((r) => [r.text, r.field, r.categoryId])).toEqual([
      ['REWE', 'payee', 'a'],
      ['Shell', 'any', 'b'],
    ]);
  });

  it('updates a rule in place and refuses an invalid update', async () => {
    const store = await ready();
    const first = store.addRule({ field: 'payee', text: 'rewe', categoryId: 'a' })!;
    store.addRule({ field: 'payee', text: 'shell', categoryId: 'b' });
    expect(store.updateRule(first, { field: 'purpose', text: 'edeka', categoryId: 'b' })).toBe(
      true,
    );
    expect(store.updateRule(first, { field: 'purpose', text: '', categoryId: 'b' })).toBe(false);
    expect(store.updateRule('missing', { field: 'payee', text: 'x', categoryId: 'a' })).toBe(false);
    expect(store.categoryRules().map((r) => [r.text, r.field])).toEqual([
      ['edeka', 'purpose'],
      ['shell', 'payee'],
    ]);
  });

  it('moves rules and stops at both ends', async () => {
    const store = await ready();
    const ids = ['x', 'y', 'z'].map((text) =>
      store.addRule({ field: 'payee', text, categoryId: 'a' })!,
    );
    store.moveRule(ids[2], -1);
    expect(store.categoryRules().map((r) => r.text)).toEqual(['x', 'z', 'y']);
    store.moveRule(ids[0], -1);
    store.moveRule(ids[1], 1);
    store.moveRule('missing', 1);
    expect(store.categoryRules().map((r) => r.text)).toEqual(['x', 'z', 'y']);
    store.moveRule(ids[0], 1);
    expect(store.categoryRules().map((r) => r.text)).toEqual(['z', 'x', 'y']);
  });

  it('removes a rule', async () => {
    const store = await ready();
    const id = store.addRule({ field: 'payee', text: 'rewe', categoryId: 'a' })!;
    store.removeRule(id);
    expect(store.categoryRules()).toEqual([]);
  });

  describe('applying a rule to stored entries', () => {
    async function withEntries() {
      const store = await ready();
      store.update((d) => ({
        ...d,
        transactions: [
          {
            id: 't1',
            amountCents: 100,
            categoryId: 'b',
            date: '2026-11-01',
            note: 'REWE Markt',
            source: 'manual',
          },
          {
            id: 't2',
            amountCents: 100,
            categoryId: 'a',
            date: '2026-11-01',
            note: 'REWE City',
            source: 'manual',
          },
          {
            id: 't3',
            amountCents: 100,
            categoryId: 'b',
            date: '2026-11-01',
            note: 'Shell',
            source: 'manual',
            purpose: 'Rewe Gutschein',
          },
          {
            id: 't4',
            amountCents: 100,
            categoryId: 'b',
            date: '2026-11-01',
            note: 'Aldi',
            source: 'manual',
          },
        ],
        deposits: [{ id: 'd1', amountCents: 500, date: '2026-11-02', payee: 'REWE Erstattung' }],
      }));
      return store;
    }

    it('lists what the rule decides and that is not in its category yet', async () => {
      const store = await withEntries();
      const id = store.addRule({ field: 'payee', text: 'rewe', categoryId: 'a' })!;
      expect(store.ruleMatches(id)).toEqual(['t1', 't3', 'd1']);
    });

    it('leaves out entries an earlier rule decides, and takes the purpose into account', async () => {
      const store = await withEntries();
      store.addRule({ field: 'payee', text: 'rewe markt', categoryId: 'b' });
      const id = store.addRule({ field: 'any', text: 'rewe', categoryId: 'a' })!;
      expect(store.ruleMatches(id)).toEqual(['t3', 'd1']);
    });

    it('moves them in one go, income included, and reports how many changed', async () => {
      const store = await withEntries();
      const id = store.addRule({ field: 'payee', text: 'rewe', categoryId: 'a' })!;
      expect(store.applyRuleToExisting(id)).toBe(3);
      expect(store.transactions().map((t) => t.categoryId)).toEqual(['a', 'a', 'a', 'b']);
      expect(store.deposits()[0].categoryId).toBe('a');
      expect(store.applyRuleToExisting(id)).toBe(0);
    });

    it('does nothing for an unknown rule and creates no rule itself', async () => {
      const store = await withEntries();
      expect(store.ruleMatches('nope')).toEqual([]);
      expect(store.applyRuleToExisting('nope')).toBe(0);
      expect(store.categoryRules()).toEqual([]);
    });

    it('returns the id of the rule an offer creates or changes', async () => {
      const store = await withEntries();
      const created = store.applyRuleOffer({ ruleId: null, text: 'Aldi', categoryId: 'a' });
      expect(store.categoryRules().map((r) => r.id)).toEqual([created]);
      expect(store.applyRuleOffer({ ruleId: created, text: 'Aldi', categoryId: 'b' })).toBe(
        created,
      );
      expect(store.applyRuleOffer({ ruleId: created, text: 'Aldi Nord', categoryId: 'b' })).toBe(
        created,
      );
      expect(store.categoryRules().map((r) => [r.text, r.categoryId])).toEqual([
        ['Aldi Nord', 'b'],
      ]);
      expect(store.applyRuleOffer({ ruleId: null, text: 'x', categoryId: 'nope' })).toBeNull();
      expect(store.applyRuleOffer({ ruleId: null, text: '  ', categoryId: 'a' })).toBeNull();
    });
  });

  it('converts legacy import rules into rules on load, longest text first', async () => {
    const { store } = setup({
      ...emptyData(),
      categories: [{ id: 'a', name: 'A', icon: 'a', color: '#fff', monthlyLimitCents: null }],
      importRules: { rewe: 'a', 'rewe markt': 'a' },
    });
    await store.init();
    expect(store.categoryRules().map((r) => [r.field, r.text, r.categoryId])).toEqual([
      ['any', 'rewe markt', 'a'],
      ['any', 'rewe', 'a'],
    ]);
    expect(store.data().importRules).toBeUndefined();
  });

  it('converts legacy rules of replaced data too', async () => {
    const store = await ready();
    store.replaceData({ ...emptyData(), importRules: { shop: 'a' } });
    expect(store.categoryRules().map((r) => r.text)).toEqual(['shop']);
    expect(store.data().importRules).toBeUndefined();
  });
});

describe('Store recurring items', () => {
  async function seeded() {
    const { store, saved } = setup(seedData());
    await store.init();
    return { store, saved };
  }
  const fields = {
    name: ' Pool ',
    amountCents: 2500,
    categoryId: 'leisure',
    interval: 'months' as const,
    everyMonths: 2,
    nextDue: '2027-01-31',
  };

  it('adds an item, trimming the name and deriving day and month', async () => {
    const { store } = await seeded();
    const id = store.addRecurring(fields)!;
    expect(store.recurring().find((r) => r.id === id)).toEqual({
      id,
      name: 'Pool',
      amountCents: 2500,
      categoryId: 'leisure',
      interval: 'months',
      everyMonths: 2,
      dayOfMonth: 31,
      nextDue: '2027-01-31',
      paused: false,
    });
    const yearly = store.addRecurring({ ...fields, interval: 'yearly', everyMonths: undefined })!;
    expect(store.recurring().find((r) => r.id === yearly)).toMatchObject({ month: 1 });
  });

  it('rejects invalid fields and changes nothing', async () => {
    const { store } = await seeded();
    const before = store.data();
    for (const bad of [
      { ...fields, name: ' ' },
      { ...fields, amountCents: 0 },
      { ...fields, amountCents: 1.5 },
      { ...fields, categoryId: 'nope' },
      { ...fields, nextDue: '2027-02-30x' },
      { ...fields, nextDue: '2027-02-31' },
      { ...fields, nextDue: '2027-04-31' },
      { ...fields, nextDue: '1999-12-01' },
      { ...fields, everyMonths: 1 },
      { ...fields, everyMonths: 25 },
      { ...fields, everyMonths: undefined },
    ]) {
      expect(store.addRecurring(bad)).toBeNull();
    }
    expect(store.updateRecurring('rec-rent', { ...fields, name: '' })).toBe(false);
    expect(store.updateRecurring('nope', fields)).toBe(false);
    expect(store.data()).toBe(before);
  });

  it('updates fields but keeps id and paused state', async () => {
    const { store } = await seeded();
    store.setRecurringPaused('rec-rent', true, '2026-11-26');
    expect(store.updateRecurring('rec-rent', { ...fields, interval: 'monthly' })).toBe(true);
    const rent = store.recurring().find((r) => r.id === 'rec-rent')!;
    expect(rent).toMatchObject({ name: 'Pool', paused: true, interval: 'monthly', dayOfMonth: 31 });
    expect(rent.everyMonths).toBeUndefined();
  });

  it('keeps the booking day when an item shown on a clamped date is edited', async () => {
    const { store } = await seeded();
    const id = store.addRecurring({ ...fields, interval: 'monthly', everyMonths: undefined })!;
    store.bookDueRecurring('2027-01-31');
    const clamped = store.recurring().find((r) => r.id === id)!;
    expect(clamped.nextDue).toBe('2027-02-28');
    store.updateRecurring(id, {
      ...fields,
      name: 'Renamed',
      interval: 'monthly',
      nextDue: '2027-02-28',
    });
    expect(store.recurring().find((r) => r.id === id)!.dayOfMonth).toBe(31);
    store.updateRecurring(id, { ...fields, interval: 'monthly', nextDue: '2027-03-15' });
    expect(store.recurring().find((r) => r.id === id)!.dayOfMonth).toBe(15);
  });

  it('deletes an item', async () => {
    const { store } = await seeded();
    expect(store.deleteRecurring('rec-rent')).toBe(true);
    expect(store.recurring().some((r) => r.id === 'rec-rent')).toBe(false);
    expect(store.deleteRecurring('rec-rent')).toBe(false);
  });

  it('resuming skips the paused period', async () => {
    const { store } = await seeded();
    store.setRecurringPaused('rec-rent', true, '2026-11-26');
    expect(store.recurring().find((r) => r.id === 'rec-rent')!.nextDue).toBe('2026-12-01');
    store.setRecurringPaused('rec-rent', false, '2027-02-10');
    expect(store.recurring().find((r) => r.id === 'rec-rent')).toMatchObject({
      paused: false,
      nextDue: '2027-03-01',
    });
  });

  describe('bookDueRecurring', () => {
    const rentBookings = (store: Store) =>
      store.transactions().filter((t) => t.id.startsWith('recurring:rec-rent:'));

    it('books missed dates and advances nextDue past today', async () => {
      const { store } = await seeded();
      store.bookDueRecurring('2027-02-01');
      expect(rentBookings(store).map((t) => t.date)).toEqual([
        '2026-12-01',
        '2027-01-01',
        '2027-02-01',
      ]);
      expect(rentBookings(store)[0]).toEqual({
        id: 'recurring:rec-rent:2026-12-01',
        amountCents: 78000,
        categoryId: 'rent',
        date: '2026-12-01',
        note: 'Rent',
        source: 'recurring',
      });
      expect(store.recurring().find((r) => r.id === 'rec-rent')!.nextDue).toBe('2027-03-01');
    });

    it('books nothing the second time on the same day', async () => {
      const { store } = await seeded();
      expect(store.bookDueRecurring('2026-12-01')).toBeGreaterThan(0);
      const after = store.data();
      expect(store.bookDueRecurring('2026-12-01')).toBe(0);
      expect(store.data()).toBe(after);
    });

    it('does not double book when the id already exists', async () => {
      const { store } = await seeded();
      store.bookDueRecurring('2026-12-01');
      store.update((d) => ({
        ...d,
        recurring: d.recurring.map((r) =>
          r.id === 'rec-rent' ? { ...r, nextDue: '2026-12-01' } : r,
        ),
      }));
      store.bookDueRecurring('2026-12-01');
      expect(rentBookings(store).length).toBe(1);
    });

    it('skips paused items and books nothing before the due date', async () => {
      const { store } = await seeded();
      store.setRecurringPaused('rec-rent', true, '2026-11-26');
      store.bookDueRecurring('2027-01-01');
      expect(rentBookings(store)).toEqual([]);
    });

    it('books nothing before the due date', async () => {
      const { store } = await seeded();
      expect(store.bookDueRecurring('2026-11-30')).toBe(0);
    });

    it('does nothing when loading failed', async () => {
      TestBed.resetTestingModule();
      const bridge: StorageBridge = {
        load: () => Promise.reject(new Error('corrupt')),
        save: () => Promise.resolve(),
      };
      TestBed.configureTestingModule({
        providers: [{ provide: STORAGE, useValue: bridge }],
      });
      const store = TestBed.inject(Store);
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      await store.init();
      store.update((d) => ({ ...d, recurring: seedData().recurring }));
      expect(store.bookDueRecurring('2030-01-01')).toBe(0);
      expect(store.transactions()).toEqual([]);
    });
  });
});

describe('localStorage bridge', () => {
  function memoryStorage(initial?: string): Storage {
    const map = new Map<string, string>(initial === undefined ? [] : [['kakeibo', initial]]);
    return {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
      removeItem: (k) => void map.delete(k),
    } as Storage;
  }

  it('round-trips data', async () => {
    const bridge = createLocalStorageBridge(memoryStorage());
    expect(await bridge.load()).toBeNull();
    await bridge.save(emptyData());
    expect(await bridge.load()).toEqual(emptyData());
  });

  it('forgets the stored data on reset', async () => {
    const bridge = createLocalStorageBridge(memoryStorage());
    await bridge.save(emptyData());
    await bridge.reset?.();
    expect(await bridge.load()).toBeNull();
  });

  it('returns a data URL for a receipt image and rejects other types', async () => {
    const bridge = createLocalStorageBridge(memoryStorage());
    const url = await bridge.saveReceipt?.(new Uint8Array([104, 105]), 'image/png');
    expect(url).toBe('data:image/png;base64,aGk=');
    await expect(bridge.saveReceipt?.(new Uint8Array([1]), 'text/html')).rejects.toThrow(
      'Unsupported',
    );
  });

  it('ignores corrupt content and unknown versions', async () => {
    expect(await createLocalStorageBridge(memoryStorage('{oops')).load()).toBeNull();
    expect(await createLocalStorageBridge(memoryStorage('{"version":2}')).load()).toBeNull();
  });

  describe('savings transfers', () => {
    it('records a transfer and keeps earlier ones', () => {
      const { store } = setup(withCategories());
      const id = store.addSavingsTransfer(5000, '2026-11-26');
      store.addSavingsTransfer(100, '2026-11-27');
      expect(id).not.toBeNull();
      expect(store.savingsTransfers().map((t) => t.amountCents)).toEqual([5000, 100]);
      expect(store.savingsTransfers()[0]).toEqual({ id, amountCents: 5000, date: '2026-11-26' });
    });

    it.each([0, -5, 1.5, NaN])('rejects the amount %s', (amount) => {
      const { store } = setup(withCategories());
      expect(store.addSavingsTransfer(amount, '2026-11-26')).toBeNull();
      expect(store.savingsTransfers()).toEqual([]);
    });

    it('rejects a transfer for an unknown goal', () => {
      const { store } = setup(withCategories());
      expect(store.addSavingsTransfer(100, '2026-11-26', 'nope')).toBeNull();
      expect(store.savingsTransfers()).toEqual([]);
    });
  });

  describe('savings goals', () => {
    it('adds a goal with a trimmed name', () => {
      const { store } = setup(withCategories());
      const id = store.addGoal('  Trip ', 100000, '2027-06-30');
      expect(store.goals()).toEqual([
        { id, name: 'Trip', targetCents: 100000, targetDate: '2027-06-30' },
      ]);
      expect(store.addGoal('Open', 5000, null)).not.toBeNull();
    });

    it.each([
      ['', 1000, null],
      ['  ', 1000, null],
      ['x', 0, null],
      ['x', 10.5, null],
      ['x', 1000, '2027-02-30'],
      ['x', 1000, 'soon'],
    ])('rejects goal %j with %s cents and date %s', (name, cents, date) => {
      const { store } = setup(withCategories());
      expect(store.addGoal(name, cents, date)).toBeNull();
      expect(store.goals()).toEqual([]);
    });

    it('records a transfer for a goal and assigns, moves and unassigns an existing one', () => {
      const { store } = setup(withCategories());
      const a = store.addGoal('A', 1000, null)!;
      const b = store.addGoal('B', 1000, null)!;
      const direct = store.addSavingsTransfer(500, '2026-11-26', a)!;
      const loose = store.addSavingsTransfer(300, '2026-11-27')!;
      const goalOf = (id: string) => store.savingsTransfers().find((t) => t.id === id)!.goalId;
      expect(goalOf(direct)).toBe(a);
      expect(goalOf(loose)).toBeUndefined();
      expect(store.assignTransfer(loose, a)).toBe(true);
      expect(goalOf(loose)).toBe(a);
      expect(store.assignTransfer(loose, b)).toBe(true);
      expect(goalOf(loose)).toBe(b);
      expect(store.assignTransfer(loose, null)).toBe(true);
      expect('goalId' in store.savingsTransfers().find((t) => t.id === loose)!).toBe(false);
    });

    it('refuses to assign an unknown transfer or goal', () => {
      const { store } = setup(withCategories());
      const g = store.addGoal('A', 1000, null)!;
      const t = store.addSavingsTransfer(500, '2026-11-26')!;
      expect(store.assignTransfer('nope', g)).toBe(false);
      expect(store.assignTransfer(t, 'nope')).toBe(false);
      expect(store.savingsTransfers()[0].goalId).toBeUndefined();
    });

    it('keeps the transfers of a deleted goal, unassigned', () => {
      const { store } = setup(withCategories());
      const g = store.addGoal('A', 1000, null)!;
      store.addSavingsTransfer(500, '2026-11-26', g);
      expect(store.removeGoal(g)).toBe(true);
      expect(store.goals()).toEqual([]);
      expect(store.savingsTransfers().length).toBe(1);
      expect(store.savingsTransfers()[0].goalId).toBeUndefined();
      expect(store.removeGoal(g)).toBe(false);
    });
  });

  describe('bulk transaction changes', () => {
    async function withTransactions() {
      const data = emptyData();
      data.categories = defaultCategories();
      const [a, b] = data.categories;
      const base = { amountCents: 500, date: '2026-11-01', note: '', source: 'manual' } as const;
      data.transactions = [
        { ...base, id: 't1', categoryId: a.id },
        { ...base, id: 't2', categoryId: a.id },
        { ...base, id: 't3', categoryId: b.id },
      ];
      const { store } = setup(data);
      await store.init();
      return { store, a: a.id, b: b.id };
    }

    it('moves only the given transactions and counts the changed ones', async () => {
      const { store, b } = await withTransactions();
      expect(store.setTransactionsCategory(['t1', 't3', 'missing'], b)).toBe(1);
      expect(store.transactions().map((t) => t.categoryId)).toEqual([
        b,
        store.transactions()[1].categoryId,
        b,
      ]);
      expect(store.transactions()[1].categoryId).not.toBe(b);
    });

    it('teaches no rule from the changed entries', async () => {
      const { store, b } = await withTransactions();
      store.setTransactionsCategory(['t1'], b);
      expect(store.categoryRules()).toEqual([]);
    });

    it('changes nothing for an unknown category or when nothing would change', async () => {
      const { store, a } = await withTransactions();
      const before = store.transactions();
      expect(store.setTransactionsCategory(['t1'], 'nope')).toBe(0);
      expect(store.setTransactionsCategory(['t1'], a)).toBe(0);
      expect(store.setTransactionsCategory([], a)).toBe(0);
      expect(store.transactions()).toBe(before);
    });

    it('deletes the given transactions in one update', async () => {
      const { store } = await withTransactions();
      expect(store.deleteTransactions(['t1', 't3', 'missing'])).toBe(2);
      expect(store.transactions().map((t) => t.id)).toEqual(['t2']);
    });

    it('deletes nothing for no or unknown ids', async () => {
      const { store } = await withTransactions();
      const before = store.transactions();
      expect(store.deleteTransactions([])).toBe(0);
      expect(store.deleteTransactions(['missing'])).toBe(0);
      expect(store.transactions()).toBe(before);
    });
  });
});

describe('Store pocket money', () => {
  it('adds entries with a trimmed name and lists them in order', () => {
    const { store } = setup(withCategories());
    expect(store.pocketMoney()).toEqual([]);
    const a = store.addPocketMoney('  Anna ', 2000)!;
    const b = store.addPocketMoney('Ben', 1500)!;
    expect(store.pocketMoney()).toEqual([
      { id: a, name: 'Anna', amountCents: 2000 },
      { id: b, name: 'Ben', amountCents: 1500 },
    ]);
  });

  it.each([
    ['', 1000],
    ['  ', 1000],
    ['Anna', 0],
    ['Anna', -5],
    ['Anna', 10.5],
  ])('rejects entry %j with %s cents', (name, cents) => {
    const { store } = setup(withCategories());
    expect(store.addPocketMoney(name, cents)).toBeNull();
    expect(store.pocketMoney()).toEqual([]);
  });

  it('changes and removes an entry, and refuses unknown ids or bad amounts', () => {
    const { store } = setup(withCategories());
    const id = store.addPocketMoney('Anna', 2000)!;
    expect(store.setPocketMoneyAmount(id, 2500)).toBe(true);
    expect(store.pocketMoney()[0].amountCents).toBe(2500);
    expect(store.setPocketMoneyAmount(id, 0)).toBe(false);
    expect(store.setPocketMoneyAmount('nope', 100)).toBe(false);
    expect(store.pocketMoney()[0].amountCents).toBe(2500);
    expect(store.removePocketMoney('nope')).toBe(false);
    expect(store.removePocketMoney(id)).toBe(true);
    expect(store.pocketMoney()).toEqual([]);
  });
});

describe('Store pocket money spends', () => {
  it('records a spend with a trimmed note and removes it', () => {
    const { store } = setup(withCategories());
    const id = store.addPocketSpend(2500, ' Game X ', '2026-11-03')!;
    expect(store.pocketSpends()).toEqual([
      { id, amountCents: 2500, date: '2026-11-03', note: 'Game X' },
    ]);
    expect(store.transactions().length).toBe(withCategories().transactions.length);
    expect(store.removePocketSpend('nope')).toBe(false);
    expect(store.removePocketSpend(id)).toBe(true);
    expect(store.pocketSpends()).toEqual([]);
  });

  it('stores the person a spend was taken from and rejects an unknown one', () => {
    const { store } = setup(withCategories());
    const anna = store.addPocketMoney('Anna', 2000)!;
    expect(store.addPocketSpend(500, '', '2026-11-03', 'nope')).toBeNull();
    const id = store.addPocketSpend(500, '', '2026-11-03', anna)!;
    expect(store.pocketSpends()).toEqual([
      { id, amountCents: 500, date: '2026-11-03', pocketId: anna, note: '' },
    ]);
  });

  it.each([
    [0, '2026-11-03'],
    [-5, '2026-11-03'],
    [10.5, '2026-11-03'],
    [100, 'yesterday'],
  ])('rejects %s cents on %s', (cents, date) => {
    const { store } = setup(withCategories());
    expect(store.addPocketSpend(cents, '', date)).toBeNull();
    expect(store.pocketSpends()).toEqual([]);
  });
});

describe('Store.importBankTransactions', () => {
  const buy = (reference: string, amountCents: number, payee = 'Corner Shop') => ({
    reference,
    bookingDate: '2026-11-30',
    amountCents,
    payee,
  });

  async function ready() {
    const stored = withCategories();
    stored.categories = stored.categories.filter((c) => c.id !== 'other');
    const { store } = setup(stored);
    await store.init();
    const [a] = store.categories();
    store.addCategory({ name: 'Other', icon: '他', color: '#888888' });
    return { store, a: a.id, other: store.categories().at(-1)!.id };
  }

  it('keeps the purpose text of a synced purchase and deposit', async () => {
    const { store } = await ready();
    store.importBankTransactions([
      { ...buy('r1', -1250), purpose: ' Ihr Einkauf ' },
      { ...buy('d1', 5000, 'Employer'), purpose: 'Lohn' },
      buy('r2', -300),
    ]);
    expect(store.transactions().at(-2)!.purpose).toBe('Ihr Einkauf');
    expect(store.transactions().at(-1)!.purpose).toBeUndefined();
    expect(store.deposits().at(-1)!.purpose).toBe('Lohn');
  });

  it('categorizes a synced purchase by a keyword in its purpose', async () => {
    const { store, a, other } = await ready();
    expect(store.addKeyword(a, 'zzgeschaeft')).toBe(true);
    store.importBankTransactions([
      { ...buy('r1', -1250, 'PayPal'), purpose: 'Rechnung ZZGeschaeft' },
      buy('r2', -300, 'PayPal'),
    ]);
    expect(store.transactions().at(-2)!.categoryId).toBe(a);
    expect(store.transactions().at(-1)!.categoryId).toBe(other);
  });

  it('adds the purpose text to an already synced entry without one', async () => {
    const { store } = await ready();
    store.importBankTransactions([buy('r1', -1250)]);
    store.importBankTransactions([{ ...buy('r1', -1250), purpose: 'Ihr Einkauf' }]);
    expect(store.transactions().filter((t) => t.externalId === 'r1')).toHaveLength(1);
    expect(store.transactions().at(-1)!.purpose).toBe('Ihr Einkauf');
  });

  it('gives a synced deposit the category of its payee rule', async () => {
    const { store, a } = await ready();
    store.addRule({ field: 'payee', text: 'employer', categoryId: a });
    store.importBankTransactions([buy('d9', 200000, 'EMPLOYER')]);
    expect(store.deposits().at(-1)!.categoryId).toBe(a);
  });

  it('gives a synced purchase the category of a rule that matches its purpose', async () => {
    const { store, a } = await ready();
    store.addRule({ field: 'purpose', text: 'abo', categoryId: a });
    store.importBankTransactions([{ ...buy('r2', -900), purpose: 'Monats-ABO Mai' }]);
    expect(store.transactions().at(-1)!.categoryId).toBe(a);
  });

  it('books purchases as imported expenses and deposits apart, in one update', async () => {
    const { store, other } = await ready();
    let updates = 0;
    const original = store.update.bind(store);
    store.update = (recipe) => {
      updates++;
      original(recipe);
    };
    const result = store.importBankTransactions([buy('r1', -1250), buy('r2', 200000, 'Employer')]);
    expect(result).toEqual({ purchases: 1, deposits: 1, needCategory: 0, conflicts: [] });
    expect(updates).toBe(1);
    expect(store.transactions().at(-1)).toMatchObject({
      amountCents: 1250,
      categoryId: other,
      note: 'Corner Shop',
      source: 'import',
      externalId: 'r1',
    });
    expect(store.deposits()).toMatchObject([
      { amountCents: 200000, payee: 'Employer', date: '2026-11-30', externalId: 'r2' },
    ]);
  });

  it('skips references that are already stored, also across calls and inside a batch', async () => {
    const { store } = await ready();
    store.importBankTransactions([buy('r1', -500), buy('r2', 900)]);
    const before = store.data();
    const result = store.importBankTransactions([buy('r1', -500), buy('r2', 900)]);
    expect(result).toEqual({ purchases: 0, deposits: 0, needCategory: 0, conflicts: [] });
    expect(store.data()).toBe(before);
    expect(store.importBankTransactions([buy('r3', -1), buy('r3', -1)]).purchases).toBe(1);
  });

  it('does not book a deleted bank purchase again', async () => {
    const { store } = await ready();
    store.importBankTransactions([buy('r1', -500)]);
    store.deleteTransactions([store.transactions()[0].id]);
    expect(store.importBankTransactions([buy('r1', -500)]).purchases).toBe(0);
    expect(store.transactions()).toHaveLength(0);
  });

  it('prefers a rule over Other and ignores a rule for a deleted category', async () => {
    const { store, a, other } = await ready();
    store.addRule({ field: 'payee', text: 'corner shop', categoryId: a });
    store.importBankTransactions([buy('r1', -500, ' Corner Shop ')]);
    expect(store.transactions().at(-1)?.categoryId).toBe(a);
    store.update((d) => ({
      ...d,
      categoryRules: [{ id: 'x', field: 'payee', text: 'corner shop', categoryId: 'gone' }],
    }));
    store.importBankTransactions([buy('r2', -500, 'Corner Shop')]);
    expect(store.transactions().at(-1)?.categoryId).toBe(other);
  });

  it('leaves purchases without a category out and offers them again later', async () => {
    const { store, other } = await ready();
    store.deleteCategory(other, store.categories()[0].id);
    const first = store.importBankTransactions([buy('r1', -500)]);
    expect(first).toEqual({ purchases: 0, deposits: 0, needCategory: 1, conflicts: [] });
    expect(store.transactions()).toHaveLength(0);
    store.addCategory({ name: 'other', icon: '他', color: '#888888' });
    expect(store.importBankTransactions([buy('r1', -500)]).purchases).toBe(1);
  });

  it('also takes the German Sonstiges category as the fallback', async () => {
    const { store, other } = await ready();
    store.deleteCategory(other, store.categories()[0].id);
    store.addCategory({ name: 'Sonstiges', icon: '他', color: '#888888' });
    expect(store.importBankTransactions([buy('r1', -500)]).purchases).toBe(1);
  });

  it('ignores zero amounts, bad dates and missing references', async () => {
    const { store } = await ready();
    const result = store.importBankTransactions([
      buy('z', 0),
      { ...buy('d', -5), bookingDate: 'soon' },
      buy('', -5),
      buy('f', -0.5),
    ]);
    expect(result).toEqual({ purchases: 0, deposits: 0, needCategory: 0, conflicts: [] });
    expect(store.deposits()).toEqual([]);
  });
});

describe('Store.setComdirectWindowDays', () => {
  it('stores a supported window and rejects others', async () => {
    const { store } = setup(withCategories());
    await store.init();
    expect(store.comdirectWindowDays()).toBe(90);
    expect(store.comdirectWindowChosen()).toBe(false);
    expect(store.setComdirectWindowDays(3650)).toBe(true);
    expect(store.comdirectWindowChosen()).toBe(true);
    expect(store.setComdirectWindowDays(365)).toBe(true);
    expect(store.comdirectWindowDays()).toBe(365);
    expect(store.setComdirectWindowDays(45)).toBe(false);
    expect(store.comdirectWindowDays()).toBe(365);
  });
});

describe('Store.setComdirectBackground', () => {
  it('is undecided until the user answers, then keeps the answer', async () => {
    const { store } = setup(withCategories());
    await store.init();
    expect(store.comdirectBackground()).toBeUndefined();
    store.setComdirectBackground(true);
    expect(store.comdirectBackground()).toBe(true);
    store.setComdirectBackground(false);
    expect(store.comdirectBackground()).toBe(false);
  });
});

describe('Store bank conflicts', () => {
  const row = (reference: string, amountCents: number, bookingDate = '2026-11-30') => ({
    reference,
    bookingDate,
    amountCents,
    payee: 'REWE',
  });

  async function ready() {
    const { store } = setup(withCategories());
    await store.init();
    const category = store.categories()[0].id;
    store.addTransaction({
      amountCents: 1250,
      categoryId: category,
      date: '2026-11-28',
      note: 'food',
    });
    return { store, category, entryId: store.transactions()[0].id };
  }

  it('holds back a purchase that matches an own entry by amount and date', async () => {
    const { store, entryId } = await ready();
    const result = store.importBankTransactions([row('r1', -1250)]);
    expect(result.purchases).toBe(0);
    expect(result.conflicts).toEqual([{ row: row('r1', -1250), kind: 'purchase', entryId }]);
    expect(store.transactions()).toHaveLength(1);
  });

  it('ignores other amounts, dates beyond the tolerance and already synced entries', async () => {
    const { store } = await ready();
    expect(store.importBankTransactions([row('r1', -1251)]).conflicts).toEqual([]);
    expect(store.importBankTransactions([row('r2', -1250, '2026-12-02')]).conflicts).toEqual([]);
    expect(store.transactions()[0].externalId).toBeUndefined();
  });

  it('pairs one entry with one row only', async () => {
    const { store } = await ready();
    const result = store.importBankTransactions([row('r1', -1250), row('r2', -1250)]);
    expect(result.conflicts).toHaveLength(1);
    expect(result.needCategory + result.purchases).toBe(1);
  });

  it('keep-entry attaches the reference so the row never comes again', async () => {
    const { store, entryId } = await ready();
    expect(
      store.resolveBankConflict(
        { row: row('r1', -1250), kind: 'purchase', entryId: entryId },
        'keep-entry',
      ),
    ).toBe(true);
    expect(store.transactions()[0]).toMatchObject({
      externalId: 'r1',
      note: 'food',
      date: '2026-11-28',
    });
    expect(store.importBankTransactions([row('r1', -1250)])).toMatchObject({
      purchases: 0,
      conflicts: [],
    });
  });

  it('use-bank takes the bank data but keeps category', async () => {
    const { store, entryId, category } = await ready();
    expect(
      store.resolveBankConflict(
        { row: row('r1', -1250), kind: 'purchase', entryId: entryId },
        'use-bank',
      ),
    ).toBe(true);
    expect(store.transactions()).toHaveLength(1);
    expect(store.transactions()[0]).toMatchObject({
      date: '2026-11-30',
      note: 'REWE',
      categoryId: category,
      source: 'import',
      externalId: 'r1',
    });
  });

  it('keep-both books the bank purchase as a new entry', async () => {
    const { store, entryId } = await ready();
    expect(
      store.resolveBankConflict(
        { row: row('r1', -1250), kind: 'purchase', entryId: entryId },
        'keep-both',
      ),
    ).toBe(true);
    expect(store.transactions()).toHaveLength(2);
    expect(store.transactions()[0].externalId).toBeUndefined();
    expect(store.transactions()[1].externalId).toBe('r1');
  });

  it('refuses when the entry is gone or the reference is known', async () => {
    const { store, entryId } = await ready();
    expect(
      store.resolveBankConflict(
        { row: row('r1', -1250), kind: 'purchase', entryId: 'missing' },
        'keep-both',
      ),
    ).toBe(false);
    store.resolveBankConflict(
      { row: row('r1', -1250), kind: 'purchase', entryId: entryId },
      'keep-entry',
    );
    expect(
      store.resolveBankConflict(
        { row: row('r1', -1250), kind: 'purchase', entryId: entryId },
        'keep-both',
      ),
    ).toBe(false);
  });

  it('holds a repeated reference in one batch only once', async () => {
    const { store } = await ready();
    store.addTransaction({
      amountCents: 1250,
      categoryId: store.categories()[0].id,
      date: '2026-11-29',
      note: 'x',
    });
    const result = store.importBankTransactions([row('r1', -1250), row('r1', -1250)]);
    expect(result.conflicts).toHaveLength(1);
  });

  it('use-bank keeps the recurring source of the entry', async () => {
    const { store, entryId } = await ready();
    store.update((d) => ({
      ...d,
      transactions: d.transactions.map((t) => ({ ...t, source: 'recurring' as const })),
    }));
    store.resolveBankConflict(
      { row: row('r1', -1250), kind: 'purchase', entryId: entryId },
      'use-bank',
    );
    expect(store.transactions()[0].source).toBe('recurring');
  });
});

describe('Store income', () => {
  async function ready() {
    const { store } = setup(withCategories());
    await store.init();
    const [a, b] = store.categories();
    return { store, a: a.id, b: b.id };
  }

  it('adds manual income with an optional category and no XP', async () => {
    const { store, a } = await ready();
    const xp = store.game().xp;
    const withCat = store.addIncome({
      amountCents: 5000,
      categoryId: a,
      date: '2026-11-05',
      note: ' Gift ',
    });
    const without = store.addIncome({
      amountCents: 700,
      categoryId: null,
      date: '2026-11-06',
      note: '',
    });
    expect(withCat).not.toBeNull();
    expect(without).not.toBeNull();
    expect(store.deposits()).toMatchObject([
      { amountCents: 5000, categoryId: a, payee: 'Gift', date: '2026-11-05' },
      { amountCents: 700, payee: '' },
    ]);
    expect(store.deposits()[1].categoryId).toBeUndefined();
    expect(store.game().xp).toBe(xp);
  });

  it('rejects income with a bad amount, date or unknown category', async () => {
    const { store, a } = await ready();
    const ok = { amountCents: 100, categoryId: a, date: '2026-11-05', note: '' };
    expect(store.addIncome({ ...ok, amountCents: 0 })).toBeNull();
    expect(store.addIncome({ ...ok, amountCents: -5 })).toBeNull();
    expect(store.addIncome({ ...ok, amountCents: 1.5 })).toBeNull();
    expect(store.addIncome({ ...ok, date: '5.11.2026' })).toBeNull();
    expect(store.addIncome({ ...ok, categoryId: 'gone' })).toBeNull();
    expect(store.deposits()).toEqual([]);
  });

  it('recategorizes and deletes income together with expenses', async () => {
    const { store, a, b } = await ready();
    const tid = store.addTransaction({
      amountCents: 100,
      categoryId: a,
      date: '2026-11-01',
      note: '',
    })!;
    const iid = store.addIncome({
      amountCents: 900,
      categoryId: null,
      date: '2026-11-02',
      note: 'Pay',
    })!;
    expect(store.setTransactionsCategory([tid, iid], b)).toBe(2);
    expect(store.deposits()[0].categoryId).toBe(b);
    expect(store.deleteTransactions([tid, iid])).toBe(2);
    expect(store.deposits()).toEqual([]);
    expect(store.transactions()).toEqual([]);
  });

  it('does not book a deleted synced deposit again', async () => {
    const { store } = await ready();
    const row = {
      reference: 'd1',
      bookingDate: '2026-11-30',
      amountCents: 200000,
      payee: 'Employer',
    };
    store.importBankTransactions([row]);
    store.deleteTransactions([store.deposits()[0].id]);
    expect(store.importBankTransactions([row]).deposits).toBe(0);
    expect(store.deposits()).toEqual([]);
  });

  it('moves income to the new category when a category is deleted', async () => {
    const { store, a, b } = await ready();
    store.addIncome({ amountCents: 900, categoryId: a, date: '2026-11-02', note: '' });
    expect(store.deleteCategory(a)).toBe(false);
    expect(store.deleteCategory(a, b)).toBe(true);
    expect(store.deposits()[0].categoryId).toBe(b);
  });
});

describe('Store income conflicts', () => {
  const income = (reference: string) => ({
    reference,
    bookingDate: '2026-11-30',
    amountCents: 200000,
    payee: 'Employer',
  });

  async function ready() {
    const { store } = setup(withCategories());
    await store.init();
    store.addIncome({ amountCents: 200000, date: '2026-11-29', note: 'salary', categoryId: null });
    return { store, entryId: store.deposits()[0].id };
  }

  it('holds back a deposit that matches manual income and resolves it', async () => {
    const { store, entryId } = await ready();
    const result = store.importBankTransactions([income('r1')]);
    expect(result.deposits).toBe(0);
    expect(result.conflicts).toEqual([{ row: income('r1'), kind: 'income', entryId }]);
    expect(store.resolveBankConflict(result.conflicts[0], 'use-bank')).toBe(true);
    expect(store.deposits()).toHaveLength(1);
    expect(store.deposits()[0]).toMatchObject({
      payee: 'Employer',
      date: '2026-11-30',
      externalId: 'r1',
    });
  });

  it('keeps both incomes on request', async () => {
    const { store } = await ready();
    const { conflicts } = store.importBankTransactions([income('r1')]);
    expect(store.resolveBankConflict(conflicts[0], 'keep-both')).toBe(true);
    expect(store.deposits()).toHaveLength(2);
    expect(store.deposits()[0].externalId).toBeUndefined();
  });
});

describe('Store reflections', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('has none by default', () => {
    const { store } = setup(withCategories());
    expect(store.reflections()).toEqual([]);
  });

  it('replaces the reflection of a month instead of adding a second one', () => {
    const { store } = setup(withCategories());
    store.skipReflection('2026-11');
    store.saveReflection({
      id: '2026-11',
      status: 'done',
      nextGoal: 'Cook more',
      updatedAt: '2026-12-02',
    });
    expect(store.reflections()).toEqual([
      { id: '2026-11', status: 'done', nextGoal: 'Cook more', updatedAt: '2026-12-02' },
    ]);
  });

  it('keeps an old reflection without quiz and mood readable, and stores them when given', async () => {
    const old = { id: '2026-10', status: 'done' as const, updatedAt: '2026-11-02' };
    const { store } = setup({ ...withCategories(), reflections: [old] });
    await store.init();
    expect(store.reflections()[0].guesses).toBeUndefined();
    store.saveReflection({
      id: '2026-11',
      status: 'done',
      guesses: { food: 12000 },
      mood: 4,
      updatedAt: '2026-12-02',
    });
    expect(store.reflections().map((r) => r.mood)).toEqual([undefined, 4]);
    expect(store.reflections()[1].guesses).toEqual({ food: 12000 });
  });

  it('stores a skipped month with today as update date', () => {
    const { store } = setup(withCategories());
    store.skipReflection('2026-11');
    expect(store.reflections()).toEqual([
      { id: '2026-11', status: 'skipped', updatedAt: '2026-12-02' },
    ]);
  });
});

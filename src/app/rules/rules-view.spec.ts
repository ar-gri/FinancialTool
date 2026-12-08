import { TestBed } from '@angular/core/testing';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { Undo } from '../ui/undo';
import { RulesView } from './rules-view';

async function render() {
  const data = {
    ...emptyData(),
    categories: [
      { id: 'food', name: 'Food', icon: '食', color: '#fff', monthlyLimitCents: null },
      { id: 'home', name: 'Home', icon: '家', color: '#fff', monthlyLimitCents: null },
    ],
  };
  const bridge: StorageBridge = {
    load: () => Promise.resolve(data),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: bridge }] });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(RulesView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(id: string, from: ParentNode = root) =>
    from.querySelector<T>(`[data-testid=${id}]`);
  const rows = () => [...root.querySelectorAll<HTMLElement>('[data-testid=rule-row]')];
  const texts = () =>
    rows().map((r) => q('rule-text', r)!.textContent!.replace(/\s+/g, ' ').trim());
  async function click(el: HTMLElement | null) {
    el!.click();
    await fixture.whenStable();
  }
  async function type(id: string, value: string) {
    const el = q<HTMLInputElement | HTMLSelectElement>(id)!;
    el.value = value;
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
    await fixture.whenStable();
  }
  /** Adds rules through the store and waits for the view to catch up. */
  async function seed(...texts: string[]) {
    for (const text of texts) store.addRule({ field: 'any', text, categoryId: 'food' });
    await fixture.whenStable();
  }
  return { store, q, rows, texts, click, type, seed, fixture, root };
}

describe('RulesView', () => {
  it('shows an empty state without rules', async () => {
    const { q } = await render();
    expect(q('rules-empty')).not.toBeNull();
  });

  it('adds a rule and lists it with its category', async () => {
    const { q, click, type, texts, rows } = await render();
    await click(q('new-rule'));
    await type('field-text', 'REWE');
    await click(q('save-rule'));
    expect(texts()).toEqual(['Receiver or message contains “REWE”']);
    expect(q('rule-category', rows()[0])!.textContent).toContain('Food');
    expect(q('editor')).toBeNull();
  });

  it('opens the editor of an edited rule inside its own row', async () => {
    const { q, click, rows, seed } = await render();
    await seed('rewe', 'aldi');
    await click(q('edit-rule', rows()[1]));
    expect(rows()).toHaveLength(2);
    expect(q('editor', rows()[1])).not.toBeNull();
    expect(q('editor', rows()[0])).toBeNull();
    expect(q('rule-text', rows()[1])).toBeNull();
    expect(q<HTMLInputElement>('field-text', rows()[1])!.value).toBe('aldi');
    expect(q('rule-text', rows()[0])).not.toBeNull();
    await click(q('cancel-rule'));
    expect(q('editor')).toBeNull();
    expect(q('rule-text', rows()[1])).not.toBeNull();
  });

  it('keeps exactly one editor when switching between edit and new', async () => {
    const { q, click, rows, seed, root } = await render();
    await seed('rewe', 'aldi');
    const editors = () => root.querySelectorAll('[data-testid=editor]').length;
    const text = () => q<HTMLInputElement>('field-text')!.value;
    await click(q('edit-rule', rows()[0]));
    expect([editors(), q('editor', rows()[0]) !== null, text()]).toEqual([1, true, 'rewe']);
    await click(q('edit-rule', rows()[1]));
    expect([editors(), q('editor', rows()[1]) !== null, text()]).toEqual([1, true, 'aldi']);
    await click(q('new-rule'));
    expect([editors(), q('editor', rows()[1]), text()]).toEqual([1, null, '']);
    await click(q('edit-rule', rows()[0]));
    expect([editors(), q('editor', rows()[0]) !== null, text()]).toEqual([1, true, 'rewe']);
  });

  it('moves focus into the editor and back to the row afterwards', async () => {
    const { q, click, rows, seed } = await render();
    await seed('rewe');
    await click(q('edit-rule', rows()[0]));
    await new Promise((r) => setTimeout(r));
    expect(document.activeElement).toBe(q('field-text'));
    await click(q('cancel-rule'));
    await new Promise((r) => setTimeout(r));
    expect(document.activeElement).toBe(q('edit-rule', rows()[0]));
  });

  it('opens the editor of a new rule above the list and explains the matching', async () => {
    const { q, click, rows, seed } = await render();
    await seed('rewe');
    await click(q('new-rule'));
    expect(q('editor')).not.toBeNull();
    expect(q('editor', rows()[0])).toBeNull();
    expect(q('match-hint')!.textContent).toContain('REWE Markt Berlin');
  });

  it('refuses a blank rule and keeps the editor open', async () => {
    const { q, click, store } = await render();
    await click(q('new-rule'));
    await click(q('save-rule'));
    expect(q('editor-error')).not.toBeNull();
    expect(store.categoryRules()).toEqual([]);
  });

  it('edits a rule in place', async () => {
    const { q, click, type, texts, rows, store, seed } = await render();
    await seed('rewe', 'aldi');
    await click(q('edit-rule', rows()[0]));
    await type('field-text', 'edeka');
    await type('field-category', 'home');
    await click(q('save-rule'));
    expect(texts()).toEqual([
      'Receiver or message contains “edeka”',
      'Receiver or message contains “aldi”',
    ]);
    expect(store.categoryRules()[0].categoryId).toBe('home');
  });

  it('reorders rules and disables the moves at the ends', async () => {
    const { q, click, texts, rows, seed } = await render();
    await seed('a', 'b');
    await click(q('rule-down', rows()[0]));
    expect(texts()).toEqual([
      'Receiver or message contains “b”',
      'Receiver or message contains “a”',
    ]);
    expect(q<HTMLButtonElement>('rule-up', rows()[0])!.disabled).toBe(true);
    expect(q<HTMLButtonElement>('rule-down', rows()[1])!.disabled).toBe(true);
  });

  it('deletes a rule only after confirmation', async () => {
    const { q, click, rows, store, seed } = await render();
    await seed('a');
    await click(q('delete-rule', rows()[0]));
    expect(store.categoryRules().length).toBe(1);
    await click(q('confirm-delete'));
    expect(store.categoryRules()).toEqual([]);
  });

  it('shows the rules in German', async () => {
    const { seed, texts, fixture } = await render();
    await seed('rewe');
    TestBed.inject(I18n).setLanguage('de');
    await fixture.whenStable();
    expect(texts()).toEqual(['Empfänger oder Verwendungszweck enthält „rewe“']);
  });

  describe('filter by category', () => {
    async function withRules() {
      const ctx = await render();
      ctx.store.addRule({ field: 'any', text: 'rewe', categoryId: 'food' });
      ctx.store.addRule({ field: 'any', text: 'miete', categoryId: 'home' });
      ctx.store.addRule({ field: 'any', text: 'edeka', categoryId: 'food' });
      await ctx.fixture.whenStable();
      return ctx;
    }

    it('shows no filter with rules for only one category', async () => {
      const { q, seed } = await render();
      await seed('rewe', 'edeka');
      expect(q('rule-filter')).toBeNull();
    });

    it('lists only categories with rules, with counts, and filters the rows', async () => {
      const { q, type, texts } = await withRules();
      const options = [...q('rule-filter')!.querySelectorAll('option')].map((o) =>
        o.textContent!.replace(/\s+/g, ' ').trim(),
      );
      expect(options).toEqual(['All categories', 'Food (2)', 'Home (1)']);
      await type('rule-filter', 'food');
      expect(texts()).toEqual([
        'Receiver or message contains “rewe”',
        'Receiver or message contains “edeka”',
      ]);
      await type('rule-filter', '');
      expect(texts()).toHaveLength(3);
    });

    it('disables reordering while filtered, because the neighbours are hidden', async () => {
      const { q, type, rows } = await withRules();
      await type('rule-filter', 'food');
      expect(q<HTMLButtonElement>('rule-down', rows()[0])!.disabled).toBe(true);
      expect(q<HTMLButtonElement>('rule-up', rows()[1])!.disabled).toBe(true);
    });

    it('starts a new rule in the filtered category and keeps a saved rule visible', async () => {
      const { q, click, type, texts } = await withRules();
      await type('rule-filter', 'home');
      await click(q('new-rule'));
      expect(q<HTMLSelectElement>('field-category')!.value).toBe('home');
      await type('field-text', 'strom');
      await type('field-category', 'food');
      await click(q('save-rule'));
      expect(q<HTMLSelectElement>('rule-filter')!.value).toBe('');
      expect(texts()).toHaveLength(4);
    });

    it('hides the filter and its effect when only one category has rules left', async () => {
      const { q, type, rows, texts, store, fixture } = await withRules();
      await type('rule-filter', 'food');
      store.removeRule(store.categoryRules().find((r) => r.text === 'miete')!.id);
      await fixture.whenStable();
      expect(q('rule-filter')).toBeNull();
      expect(texts()).toHaveLength(2);
      expect(q<HTMLButtonElement>('rule-down', rows()[0])!.disabled).toBe(false);
    });

    it('does not bring a dropped filter back when a rule for that category is added', async () => {
      const { type, fixture, store, texts } = await withRules();
      await type('rule-filter', 'home');
      store.removeRule(store.categoryRules().find((r) => r.text === 'miete')!.id);
      await fixture.whenStable();
      store.addRule({ field: 'any', text: 'strom', categoryId: 'home' });
      await fixture.whenStable();
      expect(texts()).toHaveLength(3);
    });

    it('closes the editor of a rule the new filter hides', async () => {
      const { q, click, type, rows } = await withRules();
      await click(q('edit-rule', rows()[1]));
      expect(q('editor')).not.toBeNull();
      await type('rule-filter', 'food');
      expect(q('editor')).toBeNull();
    });

    it('keeps the editor of a rule the new filter still shows', async () => {
      const { q, click, type, rows } = await withRules();
      await click(q('edit-rule', rows()[0]));
      await type('rule-filter', 'food');
      expect(q('editor')).not.toBeNull();
    });

    it('drops the filter when its category has no rules left', async () => {
      const { q, click, type, texts, rows, store } = await withRules();
      await type('rule-filter', 'home');
      await click(q('delete-rule', rows()[0]));
      await click(q('confirm-delete'));
      expect(store.categoryRules()).toHaveLength(2);
      expect(texts()).toHaveLength(2);
    });
  });

  describe('applying to stored transactions', () => {
    const entry = (id: string, note: string, categoryId: string) => ({
      id,
      amountCents: 100,
      categoryId,
      date: '2026-11-01',
      note,
      source: 'manual' as const,
    });

    async function withStored() {
      const ctx = await render();
      ctx.store.update((d) => ({
        ...d,
        transactions: [entry('t1', 'REWE Markt', 'home'), entry('t2', 'REWE City', 'home')],
      }));
      return ctx;
    }

    it('offers to apply a saved rule to the stored transactions it decides', async () => {
      const { q, click, type, store, fixture } = await withStored();
      await click(q('new-rule'));
      await type('field-text', 'rewe');
      await click(q('save-rule'));
      expect(q('rule-apply')!.textContent).toContain('Apply it to 2 stored transactions?');
      await click(q('apply-existing'));
      expect(q('rule-apply')).toBeNull();
      expect(TestBed.inject(Undo).current()!.message).toBe('2 transactions updated.');
      expect(store.transactions().map((t) => t.categoryId)).toEqual(['food', 'food']);
      await fixture.whenStable();
    });

    it('takes back an applied rule with Undo', async () => {
      const { q, click, store, seed, rows } = await withStored();
      await seed('rewe');
      const before = store.data();
      await click(q('rule-apply-row', rows()[0]));
      expect(store.transactions().map((t) => t.categoryId)).toEqual(['food', 'food']);
      TestBed.inject(Undo).run();
      expect(store.transactions()).toEqual(before.transactions);
      expect(TestBed.inject(Undo).current()).toBeNull();
    });

    it('shows no banner when the saved rule changes nothing', async () => {
      const { q, click, type } = await withStored();
      await click(q('new-rule'));
      await type('field-text', 'unrelated');
      await click(q('save-rule'));
      expect(q('rule-apply')).toBeNull();
    });

    it('applies a rule from its row and hides the button when done', async () => {
      const { q, click, rows, seed, store } = await withStored();
      await seed('rewe');
      expect(q('rule-apply-row', rows()[0])!.textContent).toContain('Apply to 2');
      await click(q('rule-apply-row', rows()[0]));
      expect(TestBed.inject(Undo).current()!.message).toBe('2 transactions updated.');
      expect(store.transactions().every((t) => t.categoryId === 'food')).toBe(true);
      expect(q('rule-apply-row', rows()[0])).toBeNull();
    });

    it('offers the apply banner after saving an edit of an existing rule', async () => {
      const { q, click, type, rows, seed, store } = await withStored();
      await seed('nothing');
      await click(q('edit-rule', rows()[0]));
      await type('field-text', 'rewe');
      await click(q('save-rule'));
      expect(q('rule-apply')!.textContent).toContain('Apply it to 2 stored transactions?');
      expect(store.categoryRules()).toHaveLength(1);
    });

    it('closes the banner when a rule moves or is deleted', async () => {
      const { q, click, type, rows, seed } = await withStored();
      await seed('other');
      await click(q('new-rule'));
      await type('field-text', 'rewe');
      await click(q('save-rule'));
      expect(q('rule-apply')).not.toBeNull();
      await click(q('rule-up', rows()[1]));
      expect(q('rule-apply')).toBeNull();
      await click(q('edit-rule', rows()[0]));
      await click(q('save-rule'));
      expect(q('rule-apply')).not.toBeNull();
      await click(q('delete-rule', rows()[1]));
      await click(q('confirm-delete'));
      expect(q('rule-apply')).toBeNull();
    });

    it('lets an earlier rule keep the entries it decides', async () => {
      const { q, rows, seed, click } = await withStored();
      await seed('rewe markt', 'rewe');
      expect(q('rule-apply-row', rows()[1])!.textContent).toContain('Apply to 1');
      await click(q('rule-down', rows()[0]));
      expect(q('rule-apply-row', rows()[0])!.textContent).toContain('Apply to 2');
    });
  });

  afterEach(() => TestBed.inject(I18n).setLanguage('en'));
  describe('match preview', () => {
    const entry = (id: string, note: string, purpose: string | undefined, date = '2026-11-01') => ({
      id,
      amountCents: 1250,
      categoryId: 'home',
      date,
      note,
      purpose,
      source: 'manual' as const,
    });

    async function withStored() {
      const ctx = await render();
      ctx.store.update((d) => ({
        ...d,
        transactions: [
          entry('recv', 'Kaufland Berlin', 'Einkauf 4711'),
          entry('msg', 'SEPA Lastschrift', 'Miete Dezember'),
        ],
      }));
      await ctx.click(ctx.q('new-rule'));
      return ctx;
    }
    const preview = (q: (id: string) => HTMLElement | null) =>
      q('match-preview')!.textContent!.replace(/\s+/g, ' ').trim();

    it('asks for a keyword while the field is empty', async () => {
      const { q } = await withStored();
      expect(preview(q)).toContain('Type a keyword');
    });

    it('counts a keyword that matches the receiver only', async () => {
      const { q, type } = await withStored();
      await type('field-text', 'kaufland');
      expect(preview(q)).toBe('1 stored transaction would change.');
    });

    it('counts a keyword that matches the message only', async () => {
      const { q, type } = await withStored();
      await type('field-text', 'miete');
      expect(preview(q)).toBe('1 stored transaction would change.');
    });

    it('counts a keyword that matches neither', async () => {
      const { q, type } = await withStored();
      await type('field-text', 'zalando');
      expect(preview(q)).toBe('No stored transaction would change.');
      expect(q('preview-toggle')).toBeNull();
    });

    it('updates while typing', async () => {
      const { q, type } = await withStored();
      await type('field-text', 'e');
      expect(preview(q)).toBe('2 stored transactions would change.');
      await type('field-text', 'kaufland');
      expect(preview(q)).toBe('1 stored transaction would change.');
    });

    it('opens a sample from the count', async () => {
      const { q, click, type, root } = await withStored();
      await type('field-text', 'e');
      expect(q('preview-sample')).toBeNull();
      await click(q('preview-toggle'));
      const lines = [...root.querySelectorAll('[data-testid=preview-entry]')].map((e) =>
        e.textContent!.replace(/\s+/g, ' ').trim(),
      );
      expect(lines).toHaveLength(2);
      expect(lines.join('|')).toContain('Kaufland Berlin');
      expect(lines.join('|')).toContain('Miete Dezember');
      await type('field-text', 'kaufland');
      expect(q('preview-sample')).toBeNull();
    });

    it('limits the sample and says how many more match', async () => {
      const { q, click, type, store, root } = await withStored();
      store.update((d) => ({
        ...d,
        transactions: Array.from({ length: 8 }, (_, n) => entry(`t${n}`, 'REWE', undefined)),
      }));
      await type('field-text', 'rewe');
      await click(q('preview-toggle'));
      expect(root.querySelectorAll('[data-testid=preview-entry]')).toHaveLength(5);
      expect(q('preview-more')!.textContent).toContain('3 more');
    });

    it('leaves out entries that already have the category', async () => {
      const { q, type, store } = await withStored();
      store.update((d) => ({
        ...d,
        transactions: [
          entry('recv', 'Kaufland Berlin', undefined),
          { ...entry('x', 'Kaufland', undefined), categoryId: 'food' },
        ],
      }));
      await type('field-text', 'kaufland');
      expect(preview(q)).toBe('1 stored transaction would change.');
    });

    it('previews an edited rule with its new text, not the stored one', async () => {
      const { q, click, type, store, rows, fixture } = await withStored();
      await click(q('cancel-rule'));
      store.addRule({ field: 'any', text: 'kaufland', categoryId: 'food' });
      await fixture.whenStable();
      await click(q('edit-rule', rows()[0]));
      expect(preview(q)).toBe('1 stored transaction would change.');
      await type('field-text', 'miete');
      expect(preview(q)).toBe('1 stored transaction would change.');
      await type('field-text', 'zalando');
      expect(preview(q)).toBe('No stored transaction would change.');
    });

    it('equals what saving and applying changes', async () => {
      const { q, click, type, store } = await withStored();
      await type('field-text', 'e');
      const shown = Number(preview(q).match(/^(\d+)/)![1]);
      await click(q('save-rule'));
      await click(q('apply-existing'));
      expect(store.transactions().filter((t) => t.categoryId === 'food')).toHaveLength(shown);
    });
  });
});

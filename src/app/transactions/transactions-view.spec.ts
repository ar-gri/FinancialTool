import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { StoreData } from '../data/model';
import { defaultCategories } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { Undo } from '../ui/undo';
import { LONG_PRESS_MS } from './row-swipe';
import { TransactionsView } from './transactions-view';

function stored(withIncome = false, extra = 0): StoreData {
  const d = emptyData();
  d.categories = defaultCategories().slice(0, 3);
  const [a, , c] = d.categories.map((x) => x.id);
  const base = { source: 'manual', date: '2026-11-10' } as const;
  d.transactions = [
    { ...base, id: 't1', note: 'REWE Markt', amountCents: 4250, categoryId: a, date: '2026-11-03' },
    { ...base, id: 't2', note: 'Deutsche Bahn', amountCents: 8990, categoryId: c },
    {
      ...base,
      id: 't3',
      note: 'Rewe City',
      amountCents: 450,
      categoryId: a,
      receipt: 'receipts/r.jpg',
    },
  ];
  for (let i = 0; i < extra; i++)
    d.transactions.push({
      source: 'manual',
      id: `x${i}`,
      note: `Bulk ${String(i).padStart(2, '0')}`,
      amountCents: 100,
      categoryId: a,
      date: '2026-10-01',
    });
  if (withIncome)
    d.deposits = [
      { id: 'i1', amountCents: 200000, date: '2026-11-12', payee: 'Employer', categoryId: c },
      { id: 'i2', amountCents: 500, date: '2026-11-02', payee: 'Refund' },
    ];
  return d;
}

/** Lets a test change the stored data before the view loads it. */
let tweak: ((d: StoreData) => void) | undefined;

async function render(
  withIncome = false,
  extra = 0,
  receiptUrl?: StorageBridge['receiptUrl'],
  query: Record<string, string> = {},
  openFilter = true,
) {
  const bridge: StorageBridge = {
    load: () => {
      const d = stored(withIncome, extra);
      tweak?.(d);
      return Promise.resolve(d);
    },
    save: () => Promise.resolve(),
    receiptUrl,
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: bridge },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
      },
    ],
  });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(TransactionsView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(id: string) =>
    root.querySelector<T>(`[data-testid="${id}"]`);
  const all = (id: string) => [...root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const notes = () => all('tx-note').map((e) => e.textContent!.trim());
  const type = async (id: string, value: string) => {
    if (q(id)!.tagName === 'APP-DATE-PICKER') {
      fixture.debugElement
        .query(By.css(`[data-testid="${id}"]`))
        .componentInstance.value.set(value);
      await fixture.whenStable();
      return;
    }
    const input = q(id) as HTMLInputElement | HTMLSelectElement;
    input.value = value;
    input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input'));
    await fixture.whenStable();
  };
  const click = async (el: HTMLElement | null) => {
    el!.click();
    await fixture.whenStable();
  };
  if (openFilter) await click(q('filter-toggle'));
  const [a, b, c] = store.categories().map((x) => x.id);
  return { store, q, all, notes, type, click, a, b, c, fixture };
}

describe('TransactionsView with bank entries', () => {
  beforeEach(() => {
    tweak = (d) => {
      d.transactions[1] = { ...d.transactions[1], source: 'import', externalId: 'ref-1' };
      d.deposits = [
        { id: 'i1', amountCents: 500, date: '2026-11-12', payee: 'Bank', externalId: 'ref-2' },
      ];
    };
  });
  afterEach(() => (tweak = undefined));

  it('offers no bin on bank entries', async () => {
    const { all, notes } = await render(true);
    expect(all('tx-delete')).toHaveLength(notes().length - 2);
  });

  it('keeps bank entries when deleting a mixed selection', async () => {
    const { store, q, all, click } = await render();
    await click(q('select-all'));
    expect(q('bank-kept')!.textContent).toContain('2 kept');
    await click(q('bulk-delete'));
    expect(q('bulk-delete-confirm')!.textContent).toContain('Delete 2 for good');
    await click(q('bulk-delete-confirm'));
    expect(store.transactions().map((t) => t.id)).toEqual(['t2']);
    expect(store.deposits().map((x) => x.id)).toEqual(['i1']);
    expect(all('tx-select').filter((b) => (b as HTMLInputElement).checked)).toHaveLength(2);
  });

  it('disables delete when only bank entries are selected, but still allows recategorizing', async () => {
    const { store, q, all, click, type, b } = await render();
    await click(all('tx-select').find((_, i) => i === 1)!);
    expect(q<HTMLButtonElement>('bulk-delete')!.disabled).toBe(true);
    await type('bulk-category', b);
    expect(store.transactions().find((t) => t.id === 't2')!.categoryId).toBe(b);
  });
});

describe('TransactionsView', () => {
  afterEach(() => (tweak = undefined));

  it('shows expenses with a minus sign and income with a plus sign', async () => {
    const { all } = await render(true);
    const amounts = all('tx-amount').map((e) => e.textContent!.replace(/\s/g, ' ').trim());
    expect(amounts[0]).toMatch(/^\+2\.000/);
    expect(amounts[1]).toMatch(/^-89,90/);
    expect(amounts[4]).toMatch(/^\+5 /);
  });

  it('shows the income category, or a note when it has none', async () => {
    const { all } = await render(true);
    const cats = all('tx-category').map((e) => {
      const select = e.querySelector('select')!;
      return select.selectedOptions[0].textContent!.trim();
    });
    expect(cats[0]).toContain(defaultCategories()[2].name);
    expect(cats[4]).toBe('No category');
  });

  it('expands and collapses the full note of a row on tap', async () => {
    const { all, click } = await render();
    const toggle = () => all('tx-note-toggle')[0];
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    await click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(toggle().closest('.note')!.classList.contains('expanded')).toBe(true);
    expect(all('tx-note-toggle')[1].getAttribute('aria-expanded')).toBe('false');
    await click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('shows the purpose text below the name and only where there is one', async () => {
    const { store, all, notes, fixture } = await render();
    expect(all('tx-purpose')).toHaveLength(0);
    const first = store.transactions()[0];
    store.update((d) => ({
      ...d,
      transactions: d.transactions.map((t) =>
        t.id === first.id ? { ...t, purpose: 'Ihr Einkauf bei ZALANDO' } : t,
      ),
    }));
    await fixture.whenStable();
    expect(all('tx-purpose').map((e) => e.textContent!.trim())).toEqual([
      'Ihr Einkauf bei ZALANDO',
    ]);
    expect(notes()).toContain(first.note);
  });

  it('changes the category of a single stored row', async () => {
    const { store, all, fixture, b } = await render();
    const select = all('tx-category-select')[2] as HTMLSelectElement;
    select.value = b;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(store.transactions().find((t) => t.id === 't1')!.categoryId).toBe(b);
  });

  it('offers to apply an accepted rule to the other stored transactions', async () => {
    const { store, all, q, click, fixture, b, c } = await render();
    store.update((d) => ({
      ...d,
      transactions: [
        ...d.transactions,
        {
          id: 't9',
          note: 'REWE Markt Berlin',
          amountCents: 100,
          categoryId: c,
          date: '2026-10-01',
          source: 'manual',
        },
      ],
    }));
    await fixture.whenStable();
    const select = all('tx-category-select')[2] as HTMLSelectElement;
    select.value = b;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    await click(q('offer-accept'));
    expect(q('rule-apply')!.textContent).toContain('Apply it to 1 stored transaction?');
    await click(q('apply-existing'));
    expect(q('rule-apply')).toBeNull();
    expect(TestBed.inject(Undo).current()!.message).toBe('1 transaction updated.');
    expect(store.transactions().find((t) => t.id === 't9')!.categoryId).toBe(b);
    TestBed.inject(Undo).run();
    expect(store.transactions().find((t) => t.id === 't9')!.categoryId).not.toBe(b);
  });

  it('offers a payee rule after a single row changes, and creates it on accept', async () => {
    const { store, all, q, click, fixture, b } = await render();
    const select = all('tx-category-select')[2] as HTMLSelectElement;
    select.value = b;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(q<HTMLInputElement>('offer-text')!.value).toBe('REWE Markt');
    await click(q('offer-accept'));
    expect(store.categoryRules().map((r) => [r.field, r.text, r.categoryId])).toEqual([
      ['any', 'REWE Markt', b],
    ]);
    expect(q('rule-offer')).toBeNull();
  });

  it('creates the rule with the text the user edited', async () => {
    const { store, all, q, click, fixture, b } = await render();
    const select = all('tx-category-select')[2] as HTMLSelectElement;
    select.value = b;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const input = q<HTMLInputElement>('offer-text')!;
    input.value = '  rewe ';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await click(q('offer-accept'));
    expect(store.categoryRules().map((r) => r.text)).toEqual(['rewe']);
  });

  it('changes the matching rule to the text the user edited', async () => {
    const { store, all, q, click, fixture, b, c } = await render();
    const ruleId = store.addRule({ field: 'payee', text: 'REWE Markt', categoryId: c })!;
    await fixture.whenStable();
    const select = all('tx-category-select')[2] as HTMLSelectElement;
    select.value = b;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const input = q<HTMLInputElement>('offer-text')!;
    expect(input.value).toBe('REWE Markt');
    input.value = 'REWE';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await click(q('offer-accept'));
    expect(store.categoryRules().map((r) => [r.id, r.text, r.categoryId])).toEqual([
      [ruleId, 'REWE', b],
    ]);
  });

  it('keeps the purpose field of a matched purpose rule when the text is edited', async () => {
    tweak = (d) => (d.transactions[0] = { ...d.transactions[0], purpose: 'Groceries' });
    const { store, all, q, click, fixture, b, c } = await render();
    const ruleId = store.addRule({ field: 'purpose', text: 'Groceries', categoryId: c })!;
    await fixture.whenStable();
    const select = all('tx-category-select')[2] as HTMLSelectElement;
    select.value = b;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const input = q<HTMLInputElement>('offer-text')!;
    expect(input.value).toBe('Groceries');
    input.value = 'Weekly groceries';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await click(q('offer-accept'));
    expect(store.categoryRules().map((r) => [r.id, r.field, r.text, r.categoryId])).toEqual([
      [ruleId, 'purpose', 'Weekly groceries', b],
    ]);
  });

  it('suggests the purpose as a rule when the transaction has no receiver', async () => {
    tweak = (d) =>
      (d.transactions[0] = { ...d.transactions[0], note: '', purpose: 'Miete Dezember' });
    const { store, all, q, click, fixture, b } = await render();
    const select = all('tx-category-select')[2] as HTMLSelectElement;
    select.value = b;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const input = q<HTMLInputElement>('offer-text')!;
    expect(input.value).toBe('Miete Dezember');
    input.value = 'Miete';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await click(q('offer-accept'));
    expect(store.categoryRules().map((r) => [r.field, r.text, r.categoryId])).toEqual([
      ['any', 'Miete', b],
    ]);
  });

  it('dismisses the offer on a backdrop tap, but not on a tap inside it', async () => {
    const { all, q, click, fixture, b } = await render();
    const select = all('tx-category-select')[2] as HTMLSelectElement;
    select.value = b;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    await click(q('rule-offer'));
    expect(q('rule-offer')).not.toBeNull();
    await click(fixture.nativeElement.querySelector('app-rule-offer'));
    expect(q('rule-offer')).toBeNull();
  });

  it('dismisses the offer on Escape', async () => {
    const { all, q, fixture, b } = await render();
    const select = all('tx-category-select')[2] as HTMLSelectElement;
    select.value = b;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(q('rule-offer')).toBeNull();
  });

  it('cannot accept the offer while the text is blank', async () => {
    const { store, all, q, fixture, b } = await render();
    const select = all('tx-category-select')[2] as HTMLSelectElement;
    select.value = b;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const input = q<HTMLInputElement>('offer-text')!;
    input.value = '   ';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(q<HTMLButtonElement>('offer-accept')!.disabled).toBe(true);
    expect(store.categoryRules()).toEqual([]);
  });

  it('bulk-deletes income together with expenses', async () => {
    const { all, click, q, store } = await render(true);
    await click(all('tx-select')[0]);
    await click(q('bulk-delete'));
    await click(q('bulk-delete-confirm'));
    expect(store.deposits().map((d) => d.id)).toEqual(['i2']);
  });

  it('lists income among the expenses, newest first', async () => {
    const { notes } = await render(true);
    expect(notes()).toEqual(['Employer', 'Deutsche Bahn', 'Rewe City', 'REWE Markt', 'Refund']);
  });

  it('lists all transactions newest first', async () => {
    const { notes, q } = await render();
    expect(notes()).toEqual(['Deutsche Bahn', 'Rewe City', 'REWE Markt']);
    expect(q('result-count')!.textContent).toContain('3 found');
    expect(q('filter-chips')).toBeNull();
  });

  it('searches the text, shows the filter and clears it', async () => {
    const { notes, q, type, click, all } = await render();
    await type('filter-text', 'rewe');
    expect(notes()).toEqual(['Rewe City', 'REWE Markt']);
    expect(all('filter-chip')[0].textContent).toContain('Text: rewe');
    await click(q('chip-clear'));
    expect(notes()).toHaveLength(3);
    expect(q('filter-chips')).toBeNull();
    expect((q('filter-text') as HTMLInputElement).value).toBe('');
  });

  it('filters by category, amount range and date range', async () => {
    const { notes, q, type, a } = await render();
    await type('filter-category', a);
    expect(notes()).toEqual(['Rewe City', 'REWE Markt']);
    await type('filter-min', '5');
    expect(notes()).toEqual(['REWE Markt']);
    await type('filter-min', '');
    await type('filter-max', '10');
    expect(notes()).toEqual(['Rewe City']);
    await type('filter-max', '');
    await type('filter-from', '2026-11-04');
    expect(notes()).toEqual(['Rewe City']);
    await type('filter-from', '');
    await type('filter-to', '2026-11-05');
    expect(notes()).toEqual(['REWE Markt']);
    expect(q('filter-chips')!.textContent).toContain('Until 2026-11-05');
  });

  it('ignores an invalid amount and says so', async () => {
    const { notes, q, type } = await render();
    await type('filter-min', 'abc');
    expect(q('filter-error')).not.toBeNull();
    expect(notes()).toHaveLength(3);
    await type('filter-min', '5');
    expect(q('filter-error')).toBeNull();
  });

  it('clears every criterion at once, including the inputs', async () => {
    const { notes, q, type, click } = await render();
    await type('filter-text', 'bahn');
    await type('filter-min', '1');
    await type('filter-to', '2026-12-31');
    expect(notes()).toEqual(['Deutsche Bahn']);
    await click(q('clear-all'));
    expect(notes()).toHaveLength(3);
    expect((q('filter-min') as HTMLInputElement).value).toBe('');
    expect(q('filter-to')!.querySelector('[data-testid="date-text"]')!.textContent).toBe(
      'Pick a date',
    );
  });

  it('shows an empty state when nothing matches', async () => {
    const { q, type } = await render();
    await type('filter-text', 'zzz');
    expect(q('no-transactions')).not.toBeNull();
    expect((q('select-all') as HTMLInputElement).disabled).toBe(true);
  });

  it('selects all filtered rows and changes their category', async () => {
    const { store, q, type, click, b, c } = await render();
    await type('filter-text', 'rewe');
    await click(q('select-all'));
    expect(q('result-count')!.textContent).toContain('2 selected');
    await type('bulk-category', b);
    expect(store.transactions().map((t) => t.categoryId)).toEqual([b, c, b]);
  });

  it('only changes selected rows that are still shown', async () => {
    const { store, q, type, click, b } = await render();
    await click(q('select-all'));
    expect(q('result-count')!.textContent).toContain('3 selected');
    await type('filter-text', 'rewe');
    expect(q('result-count')!.textContent).toContain('2 selected');
    await type('bulk-category', b);
    const category = (id: string) => store.transactions().find((t) => t.id === id)!.categoryId;
    expect(category('t1')).toBe(b);
    expect(category('t3')).toBe(b);
    expect(category('t2')).not.toBe(b);
  });

  it('deletes selected rows only after confirmation', async () => {
    const { store, q, all, click } = await render();
    await click(all('tx-select')[0]);
    await click(q('bulk-delete'));
    expect(store.transactions()).toHaveLength(3);
    await click(q('bulk-delete-cancel'));
    expect(q('bulk-delete')).not.toBeNull();
    await click(q('bulk-delete'));
    await click(q('bulk-delete-confirm'));
    expect(store.transactions().map((t) => t.id)).toEqual(['t1', 't3']);
    expect(q('bulk-delete')).toBeNull();
  });

  it('offers Undo after a bulk delete and restores the rows with their receipt', async () => {
    const { store, q, all, notes, click } = await render();
    const before = store.data();
    await click(all('tx-select')[notes().indexOf('REWE Markt')]);
    await click(all('tx-select')[notes().indexOf('Rewe City')]);
    await click(q('bulk-delete'));
    await click(q('bulk-delete-confirm'));
    expect(TestBed.inject(Undo).current()!.message).toBe('2 transactions deleted.');
    expect(store.transactions().map((t) => t.id)).toEqual(['t2']);
    TestBed.inject(Undo).run();
    expect(store.transactions()).toEqual(before.transactions);
    expect(store.transactions().find((t) => t.id === 't3')!.receipt).toBe('receipts/r.jpg');
  });

  it('offers Undo after deleting one row from its bin', async () => {
    const { store, q, all, notes, click } = await render();
    const before = store.data();
    await click(all('tx-delete')[notes().indexOf('Deutsche Bahn')]);
    await click(q('delete-confirm'));
    expect(TestBed.inject(Undo).current()!.message).toBe('1 transaction deleted.');
    expect(store.transactions().map((t) => t.id)).toEqual(['t1', 't3']);
    TestBed.inject(Undo).run();
    expect(store.transactions()).toEqual(before.transactions);
  });

  it('offers Undo after a bulk category change and restores the old categories', async () => {
    const { store, q, type, click, b } = await render();
    const before = store.data();
    await click(q('select-all'));
    await type('bulk-category', b);
    expect(TestBed.inject(Undo).current()!.message).toContain('moved to the new category');
    expect(store.transactions().every((t) => t.categoryId === b)).toBe(true);
    TestBed.inject(Undo).run();
    expect(store.transactions()).toEqual(before.transactions);
  });

  it('drops the delete confirmation when the selection changes', async () => {
    const { store, q, all, click } = await render();
    await click(all('tx-select')[0]);
    await click(q('bulk-delete'));
    await click(all('tx-select')[1]);
    expect(q('bulk-delete-confirm')).toBeNull();
    expect(store.transactions()).toHaveLength(3);
  });

  it('drops the delete confirmation when another row replaces a selected one', async () => {
    const { store, q, all, click } = await render();
    const [first, second, third] = all('tx-select');
    await click(first);
    await click(second);
    await click(q('bulk-delete'));
    await click(second);
    await click(third);
    expect(q('bulk-delete-confirm')).toBeNull();
    expect(store.transactions()).toHaveLength(3);
  });

  it('never deletes rows hidden by the filter', async () => {
    const { store, q, type, click } = await render();
    await click(q('select-all'));
    await type('filter-text', 'bahn');
    await click(q('bulk-delete'));
    await click(q('bulk-delete-confirm'));
    expect(store.transactions().map((t) => t.id)).toEqual(['t1', 't3']);
  });
  it('pages the table with at most 20 rows and resets to page 1 on filtering', async () => {
    const { all, q, click, type, notes } = await render(false, 42);
    expect(all('tx-row')).toHaveLength(20);
    expect(q('page-info')!.textContent).toMatch(/Page\s+1\s*▾\s+of 3/);
    expect((q('page-prev') as HTMLButtonElement).disabled).toBe(true);
    await click(q('page-next'));
    await click(q('page-next'));
    expect(all('tx-row')).toHaveLength(5);
    expect(q('page-info')!.textContent).toMatch(/Page\s+3\s*▾\s+of 3/);
    expect((q('page-next') as HTMLButtonElement).disabled).toBe(true);
    await type('filter-text', 'Deutsche');
    expect(notes()).toEqual(['Deutsche Bahn']);
    expect(q('page-info')!.textContent).toMatch(/Page\s+1\s*▾\s+of 1/);
  });

  describe('scrolling on page change', () => {
    let scrolled: { target: Element; options: ScrollIntoViewOptions | undefined }[];
    const original = Element.prototype.scrollIntoView;
    const originalMatchMedia = window.matchMedia;

    beforeEach(() => {
      scrolled = [];
      Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
        scrolled.push({ target: this, options: options as ScrollIntoViewOptions | undefined });
      };
    });

    afterEach(() => {
      Element.prototype.scrollIntoView = original;
      window.matchMedia = originalMatchMedia;
    });

    const settle = async (fixture: { whenStable(): Promise<unknown> }) => {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };

    it('scrolls smoothly to the start of the table on next and previous', async () => {
      const { q, click, fixture } = await render(false, 42);
      await click(q('page-next'));
      await settle(fixture);
      expect(scrolled).toHaveLength(1);
      expect(scrolled[0].target).toBe(q('tx-table'));
      expect(scrolled[0].options).toEqual({ behavior: 'smooth', block: 'start' });
      await click(q('page-prev'));
      await settle(fixture);
      expect(scrolled).toHaveLength(2);
      expect(scrolled[1].target).toBe(q('tx-table'));
    });

    it('scrolls to the start of the table when a page is picked from the list', async () => {
      const { q, click, fixture } = await render(false, 42);
      await click(q('page-current'));
      await click(q('page-option-3'));
      await settle(fixture);
      expect(scrolled.map((s) => s.target)).toEqual([q('tx-table')]);
    });

    it('does not scroll when the page stays the same', async () => {
      const { q, click, fixture } = await render(false, 42);
      await click(q('page-current'));
      await click(q('page-option-1'));
      await settle(fixture);
      expect(scrolled).toHaveLength(0);
    });

    it('does not scroll when a filter resets the page', async () => {
      const { q, click, type, fixture } = await render(false, 42);
      await click(q('page-next'));
      await settle(fixture);
      scrolled = [];
      await type('filter-text', 'Bulk');
      await settle(fixture);
      expect(q('page-info')!.textContent).toMatch(/Page\s+1/);
      expect(scrolled).toHaveLength(0);
    });

    it('jumps instead of scrolling smoothly when reduced motion is on', async () => {
      window.matchMedia = ((query: string) =>
        ({
          matches: query.includes('reduce'),
          media: query,
        }) as MediaQueryList) as typeof window.matchMedia;
      const { q, click, fixture } = await render(false, 42);
      await click(q('page-next'));
      await settle(fixture);
      expect(scrolled[0].options).toEqual({ behavior: 'auto', block: 'start' });
    });
  });

  it('shows "Page 1 of 1" with disabled buttons for a single page', async () => {
    const { q } = await render();
    expect(q('page-info')!.textContent).toMatch(/Page\s+1\s*▾\s+of 1/);
    expect((q('page-prev') as HTMLButtonElement).disabled).toBe(true);
    expect((q('page-next') as HTMLButtonElement).disabled).toBe(true);
  });

  it('jumps to a page chosen from the dropdown and closes it', async () => {
    const { all, q, click } = await render(false, 42);
    expect(q('page-list')).toBeNull();
    await click(q('page-current'));
    expect(q('page-list')!.querySelectorAll('li')).toHaveLength(3);
    await click(q('page-option-3'));
    expect(q('page-list')).toBeNull();
    expect(q('page-info')!.textContent).toMatch(/Page\s+3/);
    expect(all('tx-row')).toHaveLength(5);
  });

  it('closes the page dropdown on a click outside it', async () => {
    const { q, click } = await render(false, 42);
    await click(q('page-current'));
    await click(q('pager'));
    expect(q('page-list')).toBeNull();
  });

  it('closes the page dropdown on Escape', async () => {
    const { q, click } = await render(false, 42);
    await click(q('page-current'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await new Promise((resolve) => setTimeout(resolve));
    expect(q('page-list')).toBeNull();
  });

  it('selects all filtered rows across pages', async () => {
    const { q, click } = await render(false, 42);
    await click(q('select-all'));
    expect(q('result-count')!.textContent).toContain('45 selected');
  });

  it('steps back to the last page when deleting empties the current one', async () => {
    const { q, all, click } = await render(false, 42);
    await click(q('page-next'));
    await click(q('page-next'));
    for (const box of all('tx-select')) await click(box);
    await click(q('bulk-delete'));
    await click(q('bulk-delete-confirm'));
    expect(q('page-info')!.textContent).toMatch(/Page\s+2\s*▾\s+of 2/);
    expect(all('tx-row')).toHaveLength(20);
  });
});

describe('TransactionsView in German', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  it('shows German labels, chips, counts and the delete confirmation', async () => {
    const { q, all, type, click, fixture } = await render();
    TestBed.inject(I18n).setLanguage('de');
    await type('filter-text', 'rewe');
    await type('filter-min', '1');
    await type('filter-from', '2026-11-04');
    const root = fixture.nativeElement as HTMLElement;
    expect(q('filter-toggle')!.textContent).toContain('FILTER');
    expect(q('filter-text')!.getAttribute('placeholder')).toBe(
      'Empfänger oder Verwendungszweck suchen',
    );
    expect(q('filter-category')!.textContent).toContain('Alle Kategorien');
    const chips = all('filter-chip').map((c) => c.textContent!.replace(/\s+/g, ' '));
    expect(chips[0]).toContain('Text: rewe');
    expect(chips[1]).toContain('Ab 1 €');
    expect(chips[2]).toContain('Seit 2026-11-04');
    expect(q('result-count')!.textContent).toContain('1 gefunden, 0 ausgewählt');

    await click(all('tx-select')[0]);
    expect(q('result-count')!.textContent).toContain('1 gefunden, 1 ausgewählt');
    expect(q('bulk-category')!.textContent).toContain('Kategorie ändern…');
    await click(q('bulk-delete'));
    expect(q('bulk-delete-confirm')!.textContent).toContain('1 endgültig löschen');
    expect(q('bulk-delete-cancel')!.textContent).toContain('Abbrechen');
    await click(q('clear-all'));

    await type('filter-text', 'zzz');
    expect(q('no-transactions')!.textContent).toContain('Keine Buchungen gefunden.');
  });

  it('shows the German amount error', async () => {
    const { q, type } = await render();
    TestBed.inject(I18n).setLanguage('de');
    await type('filter-min', 'abc');
    expect(q('filter-error')!.textContent).toContain('Gib einen Betrag wie 25 oder 12,50 ein.');
  });

  describe('receipt', () => {
    it('hides the receipt button when the platform cannot display receipts', async () => {
      const { q } = await render();
      expect(q('tx-receipt')).toBeNull();
    });

    it('shows a button only on rows that have a receipt', async () => {
      const { all } = await render(false, 0, vi.fn());
      expect(all('tx-receipt')).toHaveLength(1);
    });

    it('opens the receipt image and closes it again', async () => {
      const receiptUrl = vi.fn().mockResolvedValue('http://localhost/r.jpg');
      const { q, fixture } = await render(false, 0, receiptUrl);
      q('tx-receipt')!.click();
      await fixture.whenStable();
      expect(receiptUrl).toHaveBeenCalledWith('receipts/r.jpg');
      expect(q('receipt-viewer')!.querySelector('img')!.getAttribute('src')).toBe(
        'http://localhost/r.jpg',
      );
      q('receipt-close')!.click();
      await fixture.whenStable();
      expect(q('receipt-viewer')).toBeNull();
    });
  });

  it('asks before a row is deleted with its bin and keeps it on cancel', async () => {
    const { q, all, click, notes, store, fixture } = await render();
    expect(all('tx-delete')).toHaveLength(3);
    await click(all('tx-delete')[0]);
    expect(q('delete-dialog')!.textContent).toContain('Delete "Deutsche Bahn" for good?');
    await click(q('delete-cancel'));
    expect(q('delete-dialog')).toBeNull();
    expect(notes()).toHaveLength(3);
    await click(all('tx-delete')[0]);
    q('delete-backdrop')!.click();
    await fixture.whenStable();
    expect(q('delete-dialog')).toBeNull();
    expect(store.transactions()).toHaveLength(3);
    await click(all('tx-delete')[0]);
    await click(q('delete-confirm'));
    expect(q('delete-dialog')).toBeNull();
    expect(notes()).not.toContain('Deutsche Bahn');
    expect(store.transactions()).toHaveLength(2);
  });

  it('closes the delete dialog on Escape without deleting', async () => {
    const { q, all, click, store, fixture } = await render();
    await click(all('tx-delete')[0]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(q('delete-dialog')).toBeNull();
    expect(store.transactions()).toHaveLength(3);
  });

  it('keeps the filter fields folded away until the toggle is clicked', async () => {
    const { q, click, notes } = await render(false, 0, undefined, {}, false);
    expect(q('filter-toggle')!.getAttribute('aria-expanded')).toBe('false');
    expect(q('filter-text')).toBeNull();
    await click(q('filter-toggle'));
    expect(q('filter-toggle')!.getAttribute('aria-expanded')).toBe('true');
    expect(q('filter-text')).not.toBeNull();
    await click(q('filter-toggle'));
    expect(q('filter-text')).toBeNull();
    expect(notes()).toHaveLength(3);
  });

  it('keeps a filter active and its chip visible while the fields are folded', async () => {
    const { q, all, type, click, notes } = await render();
    await type('filter-text', 'rewe');
    await click(q('filter-toggle'));
    expect(q('filter-text')).toBeNull();
    expect(notes()).toHaveLength(2);
    expect(all('filter-chip')).toHaveLength(1);
    expect(q('filter-count')!.textContent).toBe('1');
  });

  it('starts with the month and expenses a link asks for', async () => {
    const { notes, all } = await render(
      true,
      0,
      undefined,
      {
        kind: 'expense',
        from: '2026-11-01',
        to: '2026-11-05',
      },
      false,
    );
    expect(notes()).toEqual(['REWE Markt']);
    expect(all('filter-chip').map((c) => c.textContent!.trim())).toEqual(
      expect.arrayContaining(['Since 2026-11-01', 'Until 2026-11-05', 'Expenses only']),
    );
  });

  it('leaves out fixed-cost categories when a link asks for it', async () => {
    const { notes, all, store, a } = await render(false, 0, undefined, { fixed: 'exclude' }, false);
    expect(store.categories().find((c) => c.id === a)!.name).toBe('Rent');
    expect(notes()).toEqual(['Deutsche Bahn']);
    expect(all('filter-chip').map((c) => c.textContent!.trim())).toEqual(['Without fixed costs']);
  });

  it('filters to the category a link names and ignores unknown ones', async () => {
    const rentId = defaultCategories()[0].id;
    const linked = await render(false, 0, undefined, { category: rentId }, false);
    expect(linked.notes()).toEqual(['Rewe City', 'REWE Markt']);
    expect(linked.all('filter-chip').length).toBe(1);
  });

  it('ignores a category in the link that does not exist', async () => {
    const { all } = await render(false, 0, undefined, { category: 'nope' }, false);
    expect(all('filter-chip')).toEqual([]);
  });
});

describe('TransactionsView splitting', () => {
  /** Opens the editor of "Deutsche Bahn" (89,90 €), the first row. */
  async function openSplit() {
    const r = await render();
    await r.click(r.all('tx-split')[0]);
    return r;
  }
  const lines = (all: (id: string) => HTMLElement[]) =>
    all('split-line').map((l) => ({
      category: l.querySelector<HTMLSelectElement>('select')!,
      amount: l.querySelector<HTMLInputElement>('input')!,
    }));
  const set = async (
    el: HTMLInputElement | HTMLSelectElement,
    value: string,
    wait: () => Promise<unknown>,
  ) => {
    el.value = value;
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
    await wait();
  };

  it('starts with the whole amount in the current category and the rest empty', async () => {
    const { all, q, c } = await openSplit();
    const [first, second] = lines(all);
    expect(first.category.value).toBe(c);
    expect(first.amount.value).toBe('89,90');
    expect(second.amount.value).toBe('');
    expect(q<HTMLButtonElement>('split-save')!.disabled).toBe(true);
  });

  it('saves only when the parts add up to the amount', async () => {
    const { all, q, click, store, b, c, fixture } = await openSplit();
    const wait = () => fixture.whenStable();
    const [first, second] = lines(all);
    await set(first.amount, '60,00', wait);
    await set(second.category, b, wait);
    await set(second.amount, '29,89', wait);
    expect(q<HTMLButtonElement>('split-save')!.disabled).toBe(true);
    expect(q('split-left')!.textContent).toContain('still to assign');
    await set(second.amount, '29,90', wait);
    expect(q<HTMLButtonElement>('split-save')!.disabled).toBe(false);
    await click(q('split-save'));
    expect(q('split-dialog')).toBeNull();
    expect(store.transactions().find((t) => t.id === 't2')!.splits).toEqual([
      { categoryId: c, amountCents: 6000 },
      { categoryId: b, amountCents: 2990 },
    ]);
  });

  it('shows the split transaction once, with its parts', async () => {
    const { all, q, click, notes, store, b, c, fixture } = await openSplit();
    const wait = () => fixture.whenStable();
    const [first, second] = lines(all);
    await set(first.amount, '60,00', wait);
    await set(second.category, b, wait);
    await set(second.amount, '29,90', wait);
    await click(q('split-save'));
    expect(notes().filter((n) => n === 'Deutsche Bahn')).toHaveLength(1);
    expect(all('tx-split-part')).toHaveLength(2);
    expect(store.transactions()).toHaveLength(3);
    expect(c).not.toBe(b);
  });

  it('takes a split back', async () => {
    const { all, q, click, store, fixture } = await render();
    store.splitTransaction('t2', [
      { categoryId: store.categories()[0].id, amountCents: 5000 },
      { categoryId: store.categories()[1].id, amountCents: 3990 },
    ]);
    await fixture.whenStable();
    await click(all('tx-split-edit')[0]);
    await click(q('split-undo'));
    expect(store.transactions().find((t) => t.id === 't2')!.splits).toBeUndefined();
    expect(all('tx-split-edit')).toHaveLength(0);
  });

  it('keeps at least two parts', async () => {
    const { all, click } = await openSplit();
    expect(all('split-remove').every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    await click(all('split-remove')[0]);
    expect(all('split-line')).toHaveLength(2);
  });
});

describe('TransactionsView row swipe', () => {
  const touch = (row: HTMLElement, type: string, x: number, y = 0) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    const point = { clientX: x, clientY: y };
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [point] });
    Object.defineProperty(event, 'changedTouches', { value: [point] });
    row.dispatchEvent(event);
  };
  const swipe = async (
    r: Awaited<ReturnType<typeof render>>,
    note: string,
    dx: number,
  ): Promise<void> => {
    const row = r.all('tx-row')[r.notes().indexOf(note)];
    touch(row, 'touchstart', 200);
    touch(row, 'touchmove', 200 + dx / 2);
    touch(row, 'touchmove', 200 + dx);
    touch(row, 'touchend', 200 + dx);
    await r.fixture.whenStable();
  };
  const original = window.matchMedia;
  const phone = () => {
    window.matchMedia = ((q: string) =>
      ({ matches: q.includes('max-width'), media: q }) as MediaQueryList) as typeof original;
  };

  beforeEach(() => {
    phone();
    tweak = (d) => {
      d.transactions[1] = { ...d.transactions[1], source: 'import', externalId: 'ref-1' };
    };
  });
  afterEach(() => {
    tweak = undefined;
    window.matchMedia = original;
  });

  it('deletes a manual entry on a left swipe and offers undo', async () => {
    const r = await render();
    await swipe(r, 'REWE Markt', -120);
    expect(r.store.transactions().map((t) => t.id)).toEqual(['t2', 't3']);
    const undo = TestBed.inject(Undo);
    expect(undo.current()).not.toBeNull();
    undo.run();
    expect(r.store.transactions().map((t) => t.id)).toContain('t1');
  });

  it('does not delete on a swipe that is too short', async () => {
    const r = await render();
    await swipe(r, 'REWE Markt', -40);
    expect(r.store.transactions()).toHaveLength(3);
  });

  it('never deletes a bank entry by swipe, in either setting', async () => {
    const r = await render();
    await swipe(r, 'Deutsche Bahn', -120);
    r.store.update((d) => ({ ...d, settings: { ...d.settings, swipeSwap: true } }));
    await swipe(r, 'Deutsche Bahn', 120);
    expect(r.store.transactions().map((t) => t.id)).toContain('t2');
  });

  it('opens the category picker on a right swipe, also for bank entries', async () => {
    const r = await render();
    await swipe(r, 'Deutsche Bahn', 120);
    expect(r.q('row-sheet')).not.toBeNull();
    await r.click(r.all('sheet-pick')[1]);
    expect(r.q('row-sheet')).toBeNull();
    expect(r.store.transactions().find((t) => t.id === 't2')!.categoryId).toBe(r.b);
  });

  it('swaps the directions with the setting', async () => {
    const r = await render();
    r.store.update((d) => ({ ...d, settings: { ...d.settings, swipeSwap: true } }));
    await swipe(r, 'REWE Markt', -120);
    expect(r.q('row-sheet')).not.toBeNull();
    expect(r.store.transactions()).toHaveLength(3);
    await r.click(r.q('sheet-cancel'));
    await swipe(r, 'REWE Markt', 120);
    expect(r.store.transactions().map((t) => t.id)).toEqual(['t2', 't3']);
  });

  it('opens the action menu on a long press and offers delete only for manual entries', async () => {
    const r = await render();
    const press = async (note: string) => {
      const row = r.all('tx-row')[r.notes().indexOf(note)];
      touch(row, 'touchstart', 200);
      await new Promise((done) => setTimeout(done, LONG_PRESS_MS + 50));
      touch(row, 'touchend', 200);
      await r.fixture.whenStable();
    };
    await press('Deutsche Bahn');
    expect(r.q('row-sheet')).not.toBeNull();
    expect(r.q('sheet-delete')).toBeNull();
    await r.click(r.q('sheet-cancel'));
    await press('REWE Markt');
    expect(r.q('sheet-delete')).not.toBeNull();
  });
});

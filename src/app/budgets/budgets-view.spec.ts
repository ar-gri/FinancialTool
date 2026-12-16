import { TestBed } from '@angular/core/testing';
import { StoreData } from '../data/model';
import { seedData } from '../data/test-data';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { BudgetsView } from './budgets-view';

async function render(stored: StoreData) {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [{ provide: STORAGE, useValue: bridge }],
  });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(BudgetsView);
  await fixture.whenStable();
  return { store, fixture, root: fixture.nativeElement as HTMLElement };
}

const dialog = (root: HTMLElement) =>
  root.querySelector<HTMLElement>('[data-testid=budget-options-dialog]');

function card(root: HTMLElement, name: string): HTMLElement {
  const found = [...root.querySelectorAll<HTMLElement>('[data-testid=budget-card]')].find((c) =>
    c.querySelector('.card-name')!.textContent!.includes(name),
  );
  if (!found) throw new Error(`No card for ${name}`);
  return found;
}

describe('BudgetsView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('renders a card per category with spent, limit and a progress bar', async () => {
    const { root } = await render(seedData());
    expect(root.querySelectorAll('[data-testid=budget-card]').length).toBe(7);
    const groceries = card(root, 'Groceries');
    expect(groceries.querySelector('[data-testid=budget-spent]')!.textContent).toContain('412');
    expect(groceries.querySelector('[data-testid=limit-value]')!.textContent).toContain('500');
    expect(groceries.querySelector('[role=progressbar]')).not.toBeNull();
    expect(groceries.querySelector<HTMLElement>('[data-testid=bar-fill]')!.style.width).toBe('82%');
  });

  it('orders the cards from most to least spent', async () => {
    const { root } = await render(seedData());
    const spent = [...root.querySelectorAll('[data-testid=budget-spent]')].map((e) =>
      Number(e.textContent!.replace(/[^\d,]/g, '').replace(',', '.')),
    );
    expect(spent.length).toBeGreaterThan(1);
    expect(spent).toEqual([...spent].sort((a, b) => b - a));
  });

  it('shows the status tag and sets the status on the card', async () => {
    const { store, root, fixture } = await render(seedData());
    const tag = (name: string) => card(root, name).querySelector('[data-testid=status-tag]')!;

    store.setCategoryLimit('groceries', 45000);
    fixture.detectChanges();
    expect(tag('Groceries').textContent).toContain('Nearing limit');
    expect(card(root, 'Groceries').dataset['status']).toBe('warning');

    store.setCategoryLimit('groceries', 41200);
    fixture.detectChanges();
    expect(tag('Groceries').textContent).toContain('Limit reached');
    expect(card(root, 'Groceries').dataset['status']).toBe('over');

    store.setCategoryLimit('groceries', 40000);
    fixture.detectChanges();
    expect(tag('Groceries').textContent).toMatch(/Over by\s+12\s*€/);
    expect(card(root, 'Groceries').dataset['status']).toBe('over');
    expect(
      card(root, 'Groceries').querySelector<HTMLElement>('[data-testid=bar-fill]')!.style.width,
    ).toBe('100%');

    store.setCategoryLimit('groceries', 100000);
    fixture.detectChanges();
    expect(tag('Groceries').textContent).toContain('On track');
    expect(card(root, 'Groceries').dataset['status']).toBe('ok');
  });

  it('shows the rolled-over amount apart from the base limit', async () => {
    const { store, root, fixture } = await render(seedData());
    store.setCategoryLimit('groceries', 100000);
    fixture.detectChanges();
    const groceries = () => card(root, 'Groceries');
    expect(groceries().querySelector('[data-testid=rollover-amount]')).toBeNull();

    store.setCategoryRollover('groceries', true);
    fixture.detectChanges();
    expect(groceries().querySelector('[data-testid=rollover-amount]')).not.toBeNull();
    expect(groceries().querySelector('[data-testid=limit-value]')!.textContent).toContain('1.000');
  });

  it('shows on every card whether it is a fixed or variable cost', async () => {
    const data = structuredClone(seedData());
    data.categories.forEach((c) => delete c.variable);
    const groceries = data.categories.find((c) => c.id === 'groceries')!;
    groceries.paused = true;
    groceries.monthlyLimitCents = null;
    const { root } = await render(data);
    const costType = (name: string) =>
      card(root, name).querySelector('[data-testid=cost-type]')?.textContent?.trim();
    const cards = root.querySelectorAll('[data-testid=budget-card]');
    expect(root.querySelectorAll('[data-testid=cost-type]').length).toBe(cards.length);
    expect(costType('Rent')).toBe('Fixed');
    expect(costType('Subscriptions')).toBe('Fixed');
    expect(costType('Groceries')).toBe('Variable');
    expect(costType('Dining')).toBe('Variable');
  });

  it('updates the cost type on the card when it changes in the dialog', async () => {
    const { root, fixture } = await render(seedData());
    const costType = () =>
      card(root, 'Groceries').querySelector('[data-testid=cost-type]')!.textContent!.trim();
    expect(costType()).toBe('Variable');
    card(root, 'Groceries').click();
    fixture.detectChanges();
    root.querySelector<HTMLElement>('[data-testid=cost-fixed]')!.click();
    fixture.detectChanges();
    expect(costType()).toBe('Fixed');
    root.querySelector<HTMLElement>('[data-testid=cost-variable]')!.click();
    fixture.detectChanges();
    expect(costType()).toBe('Variable');
  });

  it('has no inline editors on a card', async () => {
    const { root } = await render(seedData());
    const groceries = card(root, 'Groceries');
    expect(groceries.querySelector('input, [data-testid=rollover-toggle]')).toBeNull();
    expect(dialog(root)).toBeNull();
  });

  it('opens the options dialog on a click on the card or its button', async () => {
    const { root, fixture } = await render(seedData());
    card(root, 'Groceries').click();
    fixture.detectChanges();
    expect(dialog(root)).not.toBeNull();
    expect(dialog(root)!.textContent).toContain('Groceries');

    root.querySelector<HTMLElement>('[data-testid=budget-options-close]')!.click();
    fixture.detectChanges();
    expect(dialog(root)).toBeNull();

    card(root, 'Groceries').querySelector<HTMLElement>('[data-testid=card-open]')!.click();
    fixture.detectChanges();
    expect(dialog(root)).not.toBeNull();
  });

  it('changes the limit through the dialog and the card follows', async () => {
    const { store, root, fixture } = await render(seedData());
    card(root, 'Groceries').click();
    fixture.detectChanges();
    const input = root.querySelector<HTMLInputElement>('[data-testid=limit-input]')!;
    expect(input.value).toBe('500');
    input.value = '620,50';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(store.categories().find((c) => c.id === 'groceries')!.monthlyLimitCents).toBe(62050);
    expect(
      card(root, 'Groceries').querySelector('[data-testid=limit-value]')!.textContent,
    ).toContain('620,50');
  });

  it('removes the limit through the dialog', async () => {
    const { store, root, fixture } = await render(seedData());
    card(root, 'Groceries').click();
    fixture.detectChanges();
    const input = root.querySelector<HTMLInputElement>('[data-testid=limit-input]')!;
    input.value = '';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(store.categories().find((c) => c.id === 'groceries')!.monthlyLimitCents).toBeNull();
    expect(
      card(root, 'Groceries').querySelector('[data-testid=status-tag]')!.textContent,
    ).toContain('No limit');
  });

  it('shows a paused budget as paused and returns focus to the card on close', async () => {
    const { store, root, fixture } = await render(seedData());
    document.body.appendChild(root);
    card(root, 'Groceries').querySelector<HTMLElement>('[data-testid=card-open]')!.click();
    fixture.detectChanges();
    root.querySelector<HTMLElement>('[data-testid=pause-toggle]')!.click();
    fixture.detectChanges();
    expect(store.categories().find((c) => c.id === 'groceries')!.paused).toBe(true);
    expect(
      card(root, 'Groceries').querySelector('[data-testid=status-tag]')!.textContent,
    ).toContain('Paused');
    root.querySelector<HTMLElement>('[data-testid=budget-options-close]')!.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(
      card(root, 'Groceries').querySelector('[data-testid=card-open]'),
    );
    root.remove();
  });

  it('opens the dialog from the empty-state action', async () => {
    const data = structuredClone(seedData());
    data.categories.forEach((c) => (c.monthlyLimitCents = null));
    const { root, fixture } = await render(data);
    root.querySelector<HTMLElement>('[data-testid=budgets-empty] button')!.click();
    fixture.detectChanges();
    expect(dialog(root)).not.toBeNull();
  });

  describe('new category and orphan keywords', () => {
    const click = (root: HTMLElement, id: string) =>
      root.querySelector<HTMLElement>(`[data-testid=${id}]`)!.click();

    it('creates a category from the new tile, in a dialog with the category tab only', async () => {
      const { store, root, fixture } = await render(seedData());
      const before = store.categories().length;
      click(root, 'new-category');
      fixture.detectChanges();
      expect(dialog(root)).not.toBeNull();
      expect(root.querySelector('[role=tab]')).toBeNull();
      const name = root.querySelector<HTMLInputElement>('[data-testid=category-name]')!;
      name.value = 'Pets';
      name.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      click(root, 'category-save');
      fixture.detectChanges();
      expect(store.categories().length).toBe(before + 1);
      expect(dialog(root)).toBeNull();
      expect(card(root, 'Pets')).toBeTruthy();
    });

    it('opens the create dialog from the empty-state action when no category exists', async () => {
      const data = structuredClone(seedData());
      data.categories = [];
      data.transactions = [];
      data.recurring = [];
      data.deposits = [];
      const { root, fixture } = await render(data);
      root.querySelector<HTMLElement>('[data-testid=budgets-empty] button')!.click();
      fixture.detectChanges();
      expect(dialog(root)).not.toBeNull();
    });

    it('lists keywords left behind by a deleted category', async () => {
      const { store, root, fixture } = await render(seedData());
      expect(root.querySelector('[data-testid=orphan-open]')).toBeNull();
      store.deleteCategory('health', 'dining');
      fixture.detectChanges();
      click(root, 'orphan-open');
      fixture.detectChanges();
      expect(root.querySelector('[data-testid=orphan-dialog]')).not.toBeNull();
      click(root, 'orphan-remove-all');
      await fixture.whenStable();
      expect(store.orphanKeywords()).toEqual([]);
      expect(root.querySelector('[data-testid=orphan-open]')).toBeNull();
    });
  });

  it('shows the total budget and updates it when a limit changes', async () => {
    const { store, root, fixture } = await render(seedData());
    const total = () => root.querySelector('[data-testid=budget-total]')!.textContent!;
    expect(total()).toContain('2.090');
    store.setCategoryLimit('rent', 80000);
    fixture.detectChanges();
    expect(total()).toContain('2.110');
  });

  it('keeps the limits a past month had when a limit changes later', async () => {
    const { store, root, fixture } = await render(seedData());
    const total = () => root.querySelector('[data-testid=budget-total]')!.textContent!;
    const limit = () =>
      card(root, 'Groceries').querySelector('[data-testid=limit-value]')!.textContent!;
    store.setCategoryLimit('groceries', 60000);
    fixture.detectChanges();
    expect(limit()).toContain('600');
    expect(total()).toContain('2.190');

    store.selectMonth('2026-10');
    fixture.detectChanges();
    expect(limit()).toContain('500');
    expect(total()).toContain('2.090');

    store.selectMonth('2027-01');
    fixture.detectChanges();
    expect(limit()).toContain('600');
  });

  it('tells in the dialog of a past month that a new limit applies from now on', async () => {
    const { store, root, fixture } = await render(seedData());
    card(root, 'Groceries').querySelector<HTMLElement>('[data-testid=card-open]')!.click();
    await fixture.whenStable();
    expect(root.querySelector('[data-testid=limit-past-note]')).toBeNull();

    store.selectMonth('2026-10');
    await fixture.whenStable();
    expect(
      root.querySelector('[data-testid=limit-past-note]')!.textContent!.replace(/\s+/g, ' ').trim(),
    ).toBe(
      'A new limit applies from November 2026 on. October 2026 keeps the limit it had: 500 €.',
    );
  });
});

describe('BudgetsView pocket money', () => {
  const entries = (root: HTMLElement) =>
    [...root.querySelectorAll('[data-testid=pocket-entry]')].map((e) => e.textContent!);

  function type(input: HTMLInputElement, value: string) {
    input.value = value;
  }

  async function add(root: HTMLElement, fixture: { detectChanges(): void }, n: string, a: string) {
    type(root.querySelector<HTMLInputElement>('[data-testid=pocket-name-input]')!, n);
    type(root.querySelector<HTMLInputElement>('[data-testid=pocket-new-amount]')!, a);
    root.querySelector<HTMLButtonElement>('[data-testid=pocket-add]')!.click();
    fixture.detectChanges();
  }

  it('adds a person with an amount, lists them and shows the total', async () => {
    const { store, fixture, root } = await render(seedData());
    expect(root.querySelector('[data-testid=pocket-empty]')).not.toBeNull();
    await add(root, fixture, 'Anna', '20');
    await add(root, fixture, 'Ben', '12,50');
    expect(store.pocketMoney().map((e) => [e.name, e.amountCents])).toEqual([
      ['Anna', 2000],
      ['Ben', 1250],
    ]);
    expect(entries(root).length).toBe(2);
    expect(root.querySelector('[data-testid=pocket-empty]')).toBeNull();
    expect(root.querySelector('[data-testid=pocket-total]')!.textContent).toContain('32,50');
    expect(root.querySelector<HTMLInputElement>('[data-testid=pocket-name-input]')!.value).toBe('');
  });

  it('keeps the form and shows an error for a blank name or a bad amount', async () => {
    const { store, fixture, root } = await render(seedData());
    await add(root, fixture, '', '20');
    expect(root.querySelector('[data-testid=pocket-add-error]')).not.toBeNull();
    await add(root, fixture, 'Anna', 'abc');
    expect(store.pocketMoney()).toEqual([]);
    expect(root.querySelector<HTMLInputElement>('[data-testid=pocket-name-input]')!.value).toBe(
      'Anna',
    );
    await add(root, fixture, 'Anna', '20');
    expect(root.querySelector('[data-testid=pocket-add-error]')).toBeNull();
  });

  it('changes an amount and removes a person', async () => {
    const { store, fixture, root } = await render(seedData());
    const id = store.addPocketMoney('Anna', 2000)!;
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[data-testid=pocket-amount-button]')!.click();
    fixture.detectChanges();
    const input = root.querySelector<HTMLInputElement>('[data-testid=pocket-amount-input]')!;
    input.value = '25';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(store.pocketMoney()[0]).toEqual({ id, name: 'Anna', amountCents: 2500 });

    root.querySelector<HTMLButtonElement>('[data-testid=pocket-remove]')!.click();
    fixture.detectChanges();
    expect(store.pocketMoney()).toEqual([]);
    expect(entries(root)).toEqual([]);
  });

  it('keeps the editor open on an invalid amount', async () => {
    const { store, fixture, root } = await render(seedData());
    store.addPocketMoney('Anna', 2000);
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[data-testid=pocket-amount-button]')!.click();
    fixture.detectChanges();
    const input = root.querySelector<HTMLInputElement>('[data-testid=pocket-amount-input]')!;
    input.value = '0';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=pocket-amount-error]')).not.toBeNull();
    expect(store.pocketMoney()[0].amountCents).toBe(2000);
  });
});

describe('BudgetsView in German', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T12:00:00'));
  });
  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(I18n).setLanguage('en');
  });

  it('shows German texts and a German validation message', async () => {
    const { root, fixture } = await render(seedData());
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(root.querySelector('.summary .label')?.textContent).toBe('GESAMTBUDGET PRO MONAT');
    expect(card(root, 'Rent').querySelector('[data-testid=cost-type]')!.textContent!.trim()).toBe(
      'Fix',
    );
    expect(
      card(root, 'Groceries').querySelector('[data-testid=cost-type]')!.textContent!.trim(),
    ).toBe('Variabel');
    card(root, 'Groceries').click();
    fixture.detectChanges();
    const input = root.querySelector<HTMLInputElement>('[data-testid=limit-input]')!;
    input.value = 'abc';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=limit-error]')?.textContent).toContain(
      'Gib einen Betrag über 0 ein',
    );
  });

  it('shows the empty state, rollover and nearing-limit texts in German', async () => {
    const { store, root, fixture } = await render(
      (() => {
        const data = structuredClone(seedData());
        data.categories.forEach((c) => (c.monthlyLimitCents = null));
        return data;
      })(),
    );
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    const empty = root.querySelector('[data-testid=budgets-empty]')!;
    expect(empty.textContent).toContain('Noch keine Limits festgelegt.');
    expect(empty.textContent).toContain('Erstes Limit festlegen');

    store.setCategoryLimit('groceries', 100000);
    store.setCategoryRollover('groceries', true);
    fixture.detectChanges();
    expect(
      card(root, 'Groceries').querySelector('[data-testid=rollover-amount]')!.textContent,
    ).toContain('ÜBERTRAGEN');

    store.setCategoryRollover('groceries', false);
    store.setCategoryLimit('groceries', 41200);
    fixture.detectChanges();
    expect(
      card(root, 'Groceries').querySelector('[data-testid=status-tag]')!.textContent,
    ).toContain('Limit erreicht');
  });

  it('shows the spend of the month selected in the header', async () => {
    const data = structuredClone(seedData());
    data.transactions = [
      {
        ...data.transactions[0],
        id: 'sep',
        categoryId: 'groceries',
        date: '2026-09-02',
        amountCents: 7700,
      },
    ];
    const { store, root, fixture } = await render(data);
    const spent = () =>
      card(root, 'Groceries').querySelector('[data-testid=budget-spent]')!.textContent;
    expect(spent()).not.toContain('77');

    store.stepMonth(-2);
    fixture.detectChanges();
    expect(spent()).toContain('77');
  });
});

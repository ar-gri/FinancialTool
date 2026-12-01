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
    expect(groceries.querySelector('[data-testid=limit-button]')!.textContent).toContain('500');
    expect(groceries.querySelector('[role=progressbar]')).not.toBeNull();
    expect(groceries.querySelector<HTMLElement>('[data-testid=bar-fill]')!.style.width).toBe('82%');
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

  it('toggles rollover and shows the rolled-over amount apart from the base limit', async () => {
    const { store, root, fixture } = await render(seedData());
    store.setCategoryLimit('groceries', 100000);
    fixture.detectChanges();
    const groceries = () => card(root, 'Groceries');
    expect(groceries().querySelector('[data-testid=rollover-amount]')).toBeNull();

    groceries().querySelector<HTMLInputElement>('[data-testid=rollover-toggle]')!.click();
    fixture.detectChanges();
    expect(store.categories().find((c) => c.id === 'groceries')!.rollover).toBe(true);
    const amount = groceries().querySelector('[data-testid=rollover-amount]');
    expect(amount).not.toBeNull();
    expect(groceries().querySelector('[data-testid=limit-button]')!.textContent).toContain('1.000');

    groceries().querySelector<HTMLInputElement>('[data-testid=rollover-toggle]')!.click();
    fixture.detectChanges();
    expect(groceries().querySelector('[data-testid=rollover-amount]')).toBeNull();
  });

  it('edits a limit inline and saves it on Enter', async () => {
    const { store, root, fixture } = await render(seedData());
    card(root, 'Groceries').querySelector<HTMLElement>('[data-testid=limit-button]')!.click();
    fixture.detectChanges();
    const input = card(root, 'Groceries').querySelector<HTMLInputElement>(
      '[data-testid=limit-input]',
    )!;
    expect(input.value).toBe('500');
    input.value = '620,50';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(store.categories().find((c) => c.id === 'groceries')!.monthlyLimitCents).toBe(62050);
    expect(root.querySelector('[data-testid=limit-input]')).toBeNull();
  });

  it('keeps the editor open and the limit unchanged on invalid input', async () => {
    const { store, root, fixture } = await render(seedData());
    card(root, 'Groceries').querySelector<HTMLElement>('[data-testid=limit-button]')!.click();
    fixture.detectChanges();
    const input = root.querySelector<HTMLInputElement>('[data-testid=limit-input]')!;
    input.value = 'abc';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=limit-error]')).not.toBeNull();
    expect(store.categories().find((c) => c.id === 'groceries')!.monthlyLimitCents).toBe(50000);
  });

  it('discards the edit on Escape', async () => {
    const { store, root, fixture } = await render(seedData());
    card(root, 'Groceries').querySelector<HTMLElement>('[data-testid=limit-button]')!.click();
    fixture.detectChanges();
    const input = root.querySelector<HTMLInputElement>('[data-testid=limit-input]')!;
    input.value = '1';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=limit-input]')).toBeNull();
    expect(store.categories().find((c) => c.id === 'groceries')!.monthlyLimitCents).toBe(50000);
  });

  it('removes the limit when the field is emptied', async () => {
    const { store, root, fixture } = await render(seedData());
    card(root, 'Groceries').querySelector<HTMLElement>('[data-testid=limit-button]')!.click();
    fixture.detectChanges();
    const input = root.querySelector<HTMLInputElement>('[data-testid=limit-input]')!;
    input.value = '';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(store.categories().find((c) => c.id === 'groceries')!.monthlyLimitCents).toBeNull();
    expect(
      card(root, 'Groceries').querySelector('[data-testid=status-tag]')!.textContent,
    ).toContain('No limit');
    expect(
      card(root, 'Groceries').querySelector('[data-testid=limit-button]')!.textContent,
    ).toContain('Set limit');
  });

  it('shows the total budget and updates it when a limit changes', async () => {
    const { store, root, fixture } = await render(seedData());
    const total = () => root.querySelector('[data-testid=budget-total]')!.textContent!;
    expect(total()).toContain('2.090');
    store.setCategoryLimit('rent', 80000);
    fixture.detectChanges();
    expect(total()).toContain('2.110');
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
    card(root, 'Groceries').querySelector<HTMLElement>('[data-testid=limit-button]')!.click();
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
    expect(card(root, 'Groceries').textContent).toContain(
      'Nicht ausgegebenes Budget in den nächsten Monat übertragen',
    );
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

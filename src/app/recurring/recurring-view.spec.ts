import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { StoreData } from '../data/model';
import { seedData } from '../data/test-data';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { RecurringView } from './recurring-view';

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
  const fixture = TestBed.createComponent(RecurringView);
  await fixture.whenStable();
  return { store, fixture, root: fixture.nativeElement as HTMLElement };
}

function row(root: HTMLElement, name: string): HTMLElement {
  const found = [...root.querySelectorAll<HTMLElement>('[data-testid=recurring-row]')].find((r) =>
    r.querySelector('[data-testid=recurring-name]')!.textContent!.includes(name),
  );
  if (!found) throw new Error(`No row for ${name}`);
  return found;
}

const text = (el: Element, id: string) =>
  el
    .querySelector(`[data-testid=${id}]`)!
    .textContent!.replace(/\u00a0/g, ' ')
    .trim();

describe('RecurringView list', () => {
  it('shows icon, name, schedule text, auto tag and amount per item', async () => {
    const { root } = await render(seedData());
    expect(root.querySelectorAll('[data-testid=recurring-row]').length).toBe(6);
    const rent = row(root, 'Rent');
    expect(text(rent, 'recurring-schedule')).toBe('1st of every month');
    expect(text(rent, 'recurring-tag')).toBe('auto');
    expect(text(rent, 'recurring-amount')).toBe('780 €');
    expect(rent.querySelector('.tile app-icon')).not.toBeNull();
    expect(text(row(root, 'Gym'), 'recurring-schedule')).toBe('every 3 months · 9 Dec');
    expect(text(row(root, 'Cloud'), 'recurring-schedule')).toBe('yearly · 3 Mar');
  });

  it('shows the monthly total with longer cycles normalized', async () => {
    const { root } = await render(seedData());
    // 1002.98 + 29.90 / 3 + 99.90 / 12 = 1021.27
    expect(text(root, 'fixed-total')).toContain('1.021,27 €');
    expect(text(root, 'fixed-total')).toContain('FIXED COSTS / MONTH');
  });

  it('shows an empty state', async () => {
    const { root } = await render({ ...seedData(), recurring: [] });
    expect(root.querySelector('[data-testid=recurring-empty]')).toBeTruthy();
  });
});

function click(root: HTMLElement, selector: string) {
  root.querySelector<HTMLElement>(selector)!.click();
}

function type(root: HTMLElement, id: string, value: string, event = 'input') {
  const el = root.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-testid=${id}]`)!;
  el.value = value;
  el.dispatchEvent(new Event(event));
}

describe('RecurringView editing', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  async function fill(
    ctx: Awaited<ReturnType<typeof render>>,
    values: { name: string; amount: string; repeat: string; every?: string; date: string },
  ) {
    const { root, fixture } = ctx;
    type(root, 'field-name', values.name);
    type(root, 'field-amount', values.amount);
    type(root, 'field-repeat', values.repeat, 'change');
    fixture.detectChanges();
    if (values.every) type(root, 'field-every', values.every);
    fixture.debugElement
      .query(By.css('[data-testid=field-date]'))
      .componentInstance.value.set(values.date);
    click(root, '[data-testid=save-recurring]');
    await fixture.whenStable();
  }

  it('creates an every-N-months item with its schedule text', async () => {
    const ctx = await render(seedData());
    click(ctx.root, '[data-testid=new-recurring]');
    await ctx.fixture.whenStable();
    await fill(ctx, {
      name: 'Pool',
      amount: '25,50',
      repeat: 'months',
      every: '4',
      date: '2027-02-05',
    });
    const pool = row(ctx.root, 'Pool');
    expect(text(pool, 'recurring-schedule')).toBe('every 4 months · 5 Feb');
    expect(text(pool, 'recurring-amount')).toBe('25,50 €');
    expect(ctx.root.querySelector('[data-testid=editor]')).toBeNull();
  });

  it('creates monthly and yearly items', async () => {
    const ctx = await render(seedData());
    click(ctx.root, '[data-testid=new-recurring]');
    await ctx.fixture.whenStable();
    await fill(ctx, { name: 'Zoo', amount: '10', repeat: 'monthly', date: '2026-12-22' });
    expect(text(row(ctx.root, 'Zoo'), 'recurring-schedule')).toBe('22nd of every month');
    click(ctx.root, '[data-testid=new-recurring]');
    await ctx.fixture.whenStable();
    await fill(ctx, { name: 'Tax', amount: '10', repeat: 'yearly', date: '2027-04-01' });
    expect(text(row(ctx.root, 'Tax'), 'recurring-schedule')).toBe('yearly · 1 Apr');
  });

  it('keeps the form open with a message for invalid input', async () => {
    const ctx = await render(seedData());
    click(ctx.root, '[data-testid=new-recurring]');
    await ctx.fixture.whenStable();
    await fill(ctx, { name: 'Bad', amount: 'abc', repeat: 'monthly', date: '2026-12-01' });
    expect(ctx.root.querySelector('[data-testid=editor-error]')).toBeTruthy();
    expect(ctx.store.recurring().length).toBe(6);
  });

  it('edits an item', async () => {
    const ctx = await render(seedData());
    click(row(ctx.root, 'Gym'), '[data-testid=edit-recurring]');
    await ctx.fixture.whenStable();
    expect(ctx.root.querySelector<HTMLInputElement>('[data-testid=field-every]')!.value).toBe('3');
    type(ctx.root, 'field-amount', '35');
    click(ctx.root, '[data-testid=save-recurring]');
    await ctx.fixture.whenStable();
    const gym = row(ctx.root, 'Gym');
    expect(text(gym, 'recurring-amount')).toBe('35 €');
    expect(text(gym, 'recurring-schedule')).toBe('every 3 months · 9 Dec');
  });

  it('pauses and resumes an item and drops it from the total while paused', async () => {
    const ctx = await render(seedData());
    click(row(ctx.root, 'Rent'), '[data-testid=pause-recurring]');
    await ctx.fixture.whenStable();
    expect(text(row(ctx.root, 'Rent'), 'recurring-tag')).toBe('paused');
    expect(text(ctx.root, 'fixed-total')).toContain('241,27 €');
    click(row(ctx.root, 'Rent'), '[data-testid=pause-recurring]');
    await ctx.fixture.whenStable();
    expect(text(row(ctx.root, 'Rent'), 'recurring-tag')).toBe('auto');
  });

  it('deletes an item only after confirmation', async () => {
    const ctx = await render(seedData());
    click(row(ctx.root, 'Gym'), '[data-testid=delete-recurring]');
    await ctx.fixture.whenStable();
    expect(ctx.store.recurring().length).toBe(6);
    click(ctx.root, '[data-testid=confirm-delete]');
    await ctx.fixture.whenStable();
    expect(ctx.store.recurring().some((r) => r.id === 'rec-gym')).toBe(false);
  });
});

describe('RecurringView in German', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  it('shows German texts and a German schedule', async () => {
    const { root, fixture } = await render(seedData());
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=fixed-total] .label')?.textContent).toBe(
      'FIXKOSTEN / MONAT',
    );
    expect(root.querySelector('[data-testid=new-recurring]')?.textContent).toContain(
      'Neue Fixkosten',
    );
    expect(text(row(root, 'Gym'), 'recurring-schedule')).toBe('alle 3 Monate · 9. Dez');
    expect(text(row(root, 'Cloud'), 'recurring-schedule')).toBe('jährlich · 3. Mär');
    expect(text(row(root, 'Rent'), 'recurring-schedule')).toBe('am 1. jedes Monats');
  });
});

describe('RecurringView fixed-category transactions', () => {
  it('lists non-recurring transactions of fixed categories for the selected month', async () => {
    const data = seedData();
    const { root, fixture, store } = await render({
      ...data,
      transactions: [
        ...data.transactions,
        {
          id: 'fx1',
          amountCents: 4500,
          categoryId: 'subscriptions',
          date: '2026-11-12',
          note: 'Streaming',
          source: 'manual',
        },
      ],
    });
    store.selectMonth('2026-11');
    fixture.detectChanges();
    const names = [...root.querySelectorAll('[data-testid=fixed-transaction-name]')].map((e) =>
      e.textContent!.trim(),
    );
    expect(names).toContain('Streaming');
    expect(root.querySelector('[data-testid=fixed-transactions]')).toBeTruthy();
  });

  it('hides the list when no such transaction exists', async () => {
    const { root } = await render({ ...seedData(), transactions: [] });
    expect(root.querySelector('[data-testid=fixed-transactions]')).toBeNull();
  });
});

describe('RecurringView proposals', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  function withNetflix(): StoreData {
    const base = seedData();
    const dates = ['2026-09-03', '2026-10-05', '2026-11-03', '2026-12-03'];
    return {
      ...base,
      recurring: [],
      transactions: dates.map((date, i) => ({
        id: `nf-${i}`,
        amountCents: 1399,
        categoryId: base.categories[0].id,
        date,
        note: 'NETFLIX INTERNATIONAL B.V.',
        source: 'import' as const,
      })),
    };
  }

  const count = (root: HTMLElement, id: string) =>
    root.querySelectorAll(`[data-testid=${id}]`).length;

  it('lists a detected payee with its schedule', async () => {
    const { root } = await render(withNetflix());
    expect(count(root, 'proposal-row')).toBe(1);
    expect(text(root, 'proposal-name')).toBe('NETFLIX INTERNATIONAL B.V.');
    expect(text(root, 'proposal-schedule')).toContain('3rd of every month');
    expect(text(root, 'proposal-amount')).toBe('13,99 €');
  });

  it('adds an accepted proposal to the list and removes the proposal', async () => {
    const { root, fixture, store } = await render(withNetflix());
    click(root, '[data-testid=accept-proposal]');
    await fixture.whenStable();
    expect(count(root, 'proposal-row')).toBe(0);
    expect(row(root, 'NETFLIX')).toBeTruthy();
    expect(store.recurring()).toHaveLength(1);
    expect(store.recurring()[0]).toMatchObject({ interval: 'monthly', nextDue: '2027-01-03' });
  });

  it('keeps the usual booking day when the next due date was clamped', async () => {
    const base = withNetflix();
    const dates = ['2026-10-31', '2026-11-30', '2026-12-31'];
    const { root, fixture, store } = await render({
      ...base,
      transactions: dates.map((date, i) => ({
        ...base.transactions[0],
        id: `end-${i}`,
        date,
        note: 'Rundfunk ARD ZDF',
      })),
    });
    click(root, '[data-testid=accept-proposal]');
    await fixture.whenStable();
    expect(store.recurring()[0]).toMatchObject({ nextDue: '2027-01-31', dayOfMonth: 31 });
  });

  it('keeps a dismissed proposal away, also after the data is loaded again', async () => {
    const { root, fixture, store } = await render(withNetflix());
    click(root, '[data-testid=dismiss-proposal]');
    await fixture.whenStable();
    expect(count(root, 'proposal-row')).toBe(0);
    expect(store.recurring()).toHaveLength(0);

    TestBed.resetTestingModule();
    const again = await render(store.data());
    expect(count(again.root, 'proposal-row')).toBe(0);
  });
});

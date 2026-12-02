import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { StoreData } from '../data/model';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { NOW } from '../game/game';
import { I18n } from '../i18n/i18n';
import { GoalsView } from './goals-view';

function withGoal(): StoreData {
  const d = emptyData();
  d.goals = [{ id: 'g', name: 'Trip', targetCents: 100000, targetDate: '2027-02-28' }];
  d.savingsTransfers = [
    { id: 't1', amountCents: 40000, date: '2026-11-03', goalId: 'g' },
    { id: 't2', amountCents: 2500, date: '2026-11-04' },
  ];
  return d;
}

async function render(stored: StoreData) {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: bridge },
      { provide: NOW, useValue: () => new Date('2026-11-30T12:00:00') },
    ],
  });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(GoalsView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const q = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const type = (id: string, value: string) => {
    q(id)!.setAttribute('value', value);
    (q(id) as HTMLInputElement).value = value;
  };
  const setDate = (id: string, value: string) =>
    fixture.debugElement.query(By.css(`[data-testid="${id}"]`)).componentInstance.value.set(value);
  const click = async (id: string) => {
    q(id)!.click();
    await fixture.whenStable();
  };
  return { root, q, store, type, setDate, click, fixture };
}

describe('GoalsView', () => {
  it('shows an empty state without goals', async () => {
    const { q } = await render(emptyData());
    expect(q('no-goals')).not.toBeNull();
    expect(q('goal-card')).toBeNull();
  });

  it('shows progress, remaining amount and the monthly amount', async () => {
    const { q, root } = await render(withGoal());
    expect(q('goal-title')!.textContent).toBe('Trip');
    expect(q('goal-percent')!.textContent).toContain('40 %');
    expect(q('goal-remaining')!.textContent).toMatch(/600\s€/);
    // 600 € over December to February plus November: 4 months.
    expect(q('goal-monthly')!.textContent).toMatch(/150\s€ per month/);
    expect(root.querySelector('[role=progressbar]')!.getAttribute('aria-valuenow')).toBe('40');
    expect(q('goal-done')).toBeNull();
  });

  it('shows no monthly amount for a goal without a date', async () => {
    const data = withGoal();
    data.goals![0].targetDate = null;
    const { q } = await render(data);
    expect(q('goal-monthly')).toBeNull();
  });

  it('marks a goal completed once the target is reached', async () => {
    const data = withGoal();
    data.savingsTransfers![0].amountCents = 100000;
    const { q } = await render(data);
    expect(q('goal-done')!.textContent).toBe('Completed');
    expect(q('goal-remaining')).toBeNull();
    expect(q('goal-deposit')).toBeNull();
  });

  it('assigns an unassigned transfer to a goal', async () => {
    const { q, store, fixture } = await render(withGoal());
    expect(q('unassigned')!.querySelectorAll('[data-testid=unassigned-row]').length).toBe(1);
    const select = q('assign-select') as HTMLSelectElement;
    select.value = 'g';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(store.savingsTransfers().find((t) => t.id === 't2')!.goalId).toBe('g');
    expect(q('goal-percent')!.textContent).toContain('42 %');
    expect(q('assign-select')).toBeNull();
  });

  it('saves a typed amount into the goal', async () => {
    const { q, store, type, click } = await render(withGoal());
    type('goal-deposit-amount', '100');
    await click('goal-deposit');
    const added = store.savingsTransfers().at(-1)!;
    expect(added).toMatchObject({ amountCents: 10000, goalId: 'g', date: '2026-11-30' });
    expect(q('goal-percent')!.textContent).toContain('50 %');
  });

  it('adds a goal from the form and rejects bad input', async () => {
    const { q, store, type, setDate, click } = await render(emptyData());
    type('goal-name', 'Bike');
    type('goal-target', 'abc');
    await click('goal-add');
    expect(q('goal-error')).not.toBeNull();
    expect(store.goals()).toEqual([]);

    type('goal-target', '800');
    setDate('goal-date', '2027-05-31');
    await click('goal-add');
    expect(q('goal-error')).toBeNull();
    expect(q('goal-date')!.querySelector('[data-testid="date-text"]')!.textContent).toBe(
      'Pick a date',
    );
    expect(store.goals()).toMatchObject([
      { name: 'Bike', targetCents: 80000, targetDate: '2027-05-31' },
    ]);
  });

  it('rejects an invalid date', async () => {
    const { root, fixture, q, store } = await render(emptyData());
    // A date input drops impossible values itself, so call the handler as a script or paste would.
    const view = fixture.componentInstance as unknown as {
      add(name: string, target: string, date: string, form: HTMLElement): void;
    };
    view.add('Bike', '800', '2027-02-30', root);
    await fixture.whenStable();
    expect(q('goal-error')).not.toBeNull();
    expect(store.goals()).toEqual([]);
  });

  it('deletes a goal and keeps its transfers as unassigned', async () => {
    const { root, q, store, fixture } = await render(withGoal());
    root.querySelector<HTMLElement>('.ghost')!.click();
    await fixture.whenStable();
    expect(store.goals()).toEqual([]);
    expect(q('no-goals')).not.toBeNull();
    expect(root.querySelectorAll('[data-testid=unassigned-row]').length).toBe(2);
  });
});

describe('GoalsView in German', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  it('shows a German heading and German progress text', async () => {
    const { root, q, fixture } = await render(withGoal());
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(root.querySelector('.label')?.textContent).toBe('NEUES ZIEL');
    expect(q('goal-remaining')!.textContent).toMatch(/noch 600\s€/);
    expect(q('goal-monthly')!.textContent).toMatch(/150\s€ pro Monat/);
  });
});

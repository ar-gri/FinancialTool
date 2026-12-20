import { TestBed } from '@angular/core/testing';
import { Category, StoreData } from '../data/model';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { ReflectionFlow } from './reflection-flow';
import { ReflectionDialog } from './reflection-dialog';

const food: Category = {
  id: 'food',
  name: 'Dining',
  icon: 'utensils',
  color: '#fff',
  monthlyLimitCents: 10000,
};

const stored = (): StoreData => ({
  ...emptyData(),
  categories: [food],
  deposits: [{ id: 'd1', amountCents: 200000, date: '2026-11-01', payee: 'Job' }],
  transactions: [
    {
      id: 'big',
      amountCents: 15000,
      categoryId: 'food',
      date: '2026-11-10',
      note: 'Dinner',
      source: 'manual',
    },
    {
      id: 'small',
      amountCents: 2000,
      categoryId: 'food',
      date: '2026-11-12',
      note: 'Snack',
      source: 'manual',
    },
  ],
});

async function render(data = stored()) {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(data),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: bridge }] });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(ReflectionDialog);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const el = <T extends HTMLElement>(id: string) => root.querySelector<T>(`[data-testid=${id}]`);
  const click = async (id: string) => {
    el(id)!.click();
    await fixture.whenStable();
  };
  const type = async (id: string, value: string) => {
    const input = el<HTMLInputElement>(id)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  return { store, fixture, el, click, type };
}

/** Clicks Next on every step; the quiz step needs its reveal first. */
async function clickThroughAllSteps(
  click: (id: string) => Promise<void>,
  el: (id: string) => HTMLElement | null,
): Promise<void> {
  for (let i = 0; i < 8; i++) {
    if (el('reflection-quiz-reveal')) await click('reflection-quiz-reveal');
    await click('reflection-next');
  }
}

describe('ReflectionDialog', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('opens on its own for the month just ended, at step 1 with prefilled income', async () => {
    const { el } = await render();
    expect(el('reflection-dialog')).not.toBeNull();
    expect(el<HTMLInputElement>('reflection-income-input')!.value).toBe('2000');
  });

  it('stays closed when the month has no data', async () => {
    const { el } = await render(emptyData());
    expect(el('reflection-dialog')).toBeNull();
  });

  it('walks all eight steps and stores the answers on Done', async () => {
    const { store, el, click, type } = await render();
    await type('reflection-goal-input', '300');
    await click('reflection-next');
    expect(el<HTMLInputElement>('reflection-saved-input')!.value).toBe('1830');
    await type('reflection-saved-input', '250,50');
    await click('reflection-next');
    expect(el('reflection-spent')!.textContent).toContain('170');
    await click('reflection-next');
    await type('reflection-guess-input', '120');
    expect(el<HTMLButtonElement>('reflection-next')!.disabled).toBe(true);
    await click('reflection-quiz-reveal');
    const row = el('reflection-quiz-row')!.textContent!;
    expect(row).toContain('170');
    expect(row).toContain('120');
    expect(row).toContain('50');
    expect(row).toContain('too low');
    await click('reflection-next');
    el<HTMLInputElement>('reflection-biggest-option')!.click();
    await click('reflection-next');
    expect(el('reflection-over-list')!.textContent).toContain('Dining');
    expect(el('reflection-over-list')!.textContent).toContain('70');
    await type('reflection-over-note', 'Birthday');
    await click('reflection-next');
    el<HTMLInputElement>('reflection-mood-option')!.click();
    await click('reflection-next');
    await click('reflection-suggestion');
    expect(el('reflection-next')!.textContent).toContain('Done');
    await click('reflection-next');

    expect(store.reflections()).toEqual([
      {
        id: '2026-11',
        status: 'done',
        incomeCents: 200000,
        savingsGoalCents: 30000,
        savedCents: 25050,
        biggestExpenseId: 'big',
        overBudgetNote: 'Birthday',
        nextGoal: 'Cook at home more often',
        guesses: { food: 12000 },
        mood: 1,
        updatedAt: '2026-12-02',
      },
    ]);
    // The dialog stays open on the finish screen, which shows the reward.
    expect(el('reflection-finished')).not.toBeNull();
    expect(el('reflection-reward')!.textContent).toContain('+50 gold');
    expect(store.game().goldEarned).toBe(50);
    await click('reflection-close');
    expect(el('reflection-dialog')).toBeNull();
  });

  it('pays nothing on Skip', async () => {
    const { store, click } = await render();
    await click('reflection-skip');
    expect(store.game().goldEarned).toBe(0);
  });

  it('does not pay twice when the finished month is reflected on again', async () => {
    const { store, fixture, el, click } = await render();
    await clickThroughAllSteps(click, el);
    await click('reflection-close');
    TestBed.inject(ReflectionFlow).open();
    await fixture.whenStable();
    await clickThroughAllSteps(click, el);
    expect(el('reflection-reward')).toBeNull();
    expect(el('reflection-reward-paid')).not.toBeNull();
    expect(store.game().goldEarned).toBe(50);
  });

  it('blocks Next on an unreadable amount and disables Back on the first step', async () => {
    const { el, type } = await render();
    expect(el<HTMLButtonElement>('reflection-back')!.disabled).toBe(true);
    await type('reflection-goal-input', 'abc');
    expect(el<HTMLButtonElement>('reflection-next')!.disabled).toBe(true);
  });

  it('goes back one step with Back', async () => {
    const { el, click } = await render();
    await click('reflection-next');
    await click('reflection-back');
    expect(el('reflection-income-input')).not.toBeNull();
  });

  it('stores a skipped month on Skip', async () => {
    const { store, el, click } = await render();
    await click('reflection-skip');
    expect(store.reflections().map((r) => [r.id, r.status])).toEqual([['2026-11', 'skipped']]);
    expect(el('reflection-dialog')).toBeNull();
  });

  it('stores nothing on Later and closes', async () => {
    const { store, el, click } = await render();
    await click('reflection-later');
    expect(store.reflections()).toEqual([]);
    expect(el('reflection-dialog')).toBeNull();
  });

  it('shows a fallback label when the saved biggest expense was deleted', async () => {
    const data = stored();
    data.reflections = [
      { id: '2026-11', status: 'done', biggestExpenseId: 'gone', updatedAt: '2026-12-01' },
    ];
    const { store, fixture, el, click } = await render(data);
    // A done month does not open by itself; the More menu does.
    expect(store.reflections().length).toBe(1);
    TestBed.inject(ReflectionFlow).open();
    await fixture.whenStable();
    await click('reflection-next');
    await click('reflection-next');
    await click('reflection-next');
    await click('reflection-quiz-reveal');
    await click('reflection-next');
    expect(el('reflection-biggest-missing')!.parentElement!.textContent).toContain(
      'no longer exists',
    );
    expect(el('reflection-skip')).toBeNull();
  });

  it('lets Next pass the quiz step when nothing was spent and shows a hint', async () => {
    const data = stored();
    data.transactions = [];
    const { el, click } = await render(data);
    await click('reflection-next');
    await click('reflection-next');
    await click('reflection-next');
    expect(el('reflection-quiz-empty')).not.toBeNull();
    expect(el<HTMLButtonElement>('reflection-next')!.disabled).toBe(false);
  });

  it('skips a category without a guess and marks it as such in the reveal', async () => {
    const { store, el, click } = await render();
    for (let i = 0; i < 3; i++) await click('reflection-next');
    await click('reflection-quiz-reveal');
    expect(el('reflection-quiz-row')!.textContent).toContain('No guess');
    for (let i = 0; i < 5; i++) await click('reflection-next');
    expect(store.reflections()[0].guesses).toBeUndefined();
    expect(store.reflections()[0].mood).toBeUndefined();
  });

  it('prefills guesses and mood of a finished reflection when it is reopened', async () => {
    const data = stored();
    data.reflections = [
      {
        id: '2026-11',
        status: 'done',
        guesses: { food: 12000 },
        mood: 4,
        updatedAt: '2026-12-01',
      },
    ];
    const { fixture, el, click } = await render(data);
    TestBed.inject(ReflectionFlow).open();
    await fixture.whenStable();
    for (let i = 0; i < 3; i++) await click('reflection-next');
    expect(el<HTMLInputElement>('reflection-guess-input')!.value).toBe('120');
    await click('reflection-quiz-reveal');
    for (let i = 0; i < 3; i++) await click('reflection-next');
    const options = fixture.nativeElement.querySelectorAll('[data-testid=reflection-mood-option]');
    expect([...options].map((o) => (o as HTMLInputElement).checked)).toEqual([
      false,
      false,
      false,
      true,
      false,
    ]);
  });
});

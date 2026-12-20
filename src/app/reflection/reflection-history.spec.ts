import { TestBed } from '@angular/core/testing';
import { StoreData } from '../data/model';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { ReflectionFlow } from './reflection-flow';
import { ReflectionHistory } from './reflection-history';

const stored = (): StoreData => ({
  ...emptyData(),
  categories: [{ id: 'food', name: 'Dining', icon: 'x', color: '#fff', monthlyLimitCents: null }],
  transactions: [
    {
      id: 't',
      amountCents: 10000,
      categoryId: 'food',
      date: '2026-10-10',
      note: '',
      source: 'manual',
    },
  ],
  reflections: [
    { id: '2026-09', status: 'done', mood: 2, updatedAt: '2026-10-01' },
    {
      id: '2026-10',
      status: 'done',
      savedCents: 25000,
      nextGoal: 'Cook more',
      mood: 5,
      guesses: { food: 10500 },
      updatedAt: '2026-11-01',
    },
    { id: '2026-08', status: 'skipped', updatedAt: '2026-09-01' },
  ],
});

async function render(data: StoreData) {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(data),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: bridge }] });
  await TestBed.inject(Store).init();
  const flow = TestBed.inject(ReflectionFlow);
  const fixture = TestBed.createComponent(ReflectionHistory);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const open = async () => {
    flow.openHistory();
    await fixture.whenStable();
  };
  return { flow, fixture, root, open };
}

describe('ReflectionHistory', () => {
  it('is hidden until opened', async () => {
    const { root } = await render(stored());
    expect(root.querySelector('[data-testid=reflection-history]')).toBeNull();
  });

  it('lists finished months newest first with mood, saved amount, goal and quiz result', async () => {
    const { root, open } = await render(stored());
    await open();
    const rows = [...root.querySelectorAll('[data-testid=reflection-history-row]')];
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('250');
    expect(rows[0].textContent).toContain('Cook more');
    expect(rows[0].textContent).toContain('Great');
    expect(rows[0].textContent).toContain('1 of 1');
    expect(rows[1].textContent).toContain('Meh');
    expect(rows[1].textContent).not.toContain('Quiz');
  });

  it('shows a hint when there is no finished reflection', async () => {
    const { root, open } = await render(emptyData());
    await open();
    expect(root.querySelector('[data-testid=reflection-history-empty]')).not.toBeNull();
  });

  it('closes with the close button', async () => {
    const { root, fixture, open } = await render(stored());
    await open();
    root.querySelector<HTMLButtonElement>('[data-testid=reflection-history-close]')!.click();
    await fixture.whenStable();
    expect(root.querySelector('[data-testid=reflection-history]')).toBeNull();
  });
});

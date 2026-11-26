import { TestBed } from '@angular/core/testing';
import { Category, StoreData, Transaction } from '../data/model';
import { SEED_ENABLED } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { AnnualView } from './annual-view';

const cat = (id: string, limit: number | null): Category => ({
  id,
  name: id,
  icon: id[0],
  color: '#abc',
  monthlyLimitCents: limit,
});
const tx = (id: string, categoryId: string, date: string, amountCents: number): Transaction => ({
  id,
  categoryId,
  date,
  amountCents,
  note: '',
  source: 'manual',
});

function data(transactions: Transaction[], categories: Category[]): StoreData {
  return {
    version: 1,
    categories,
    transactions,
    recurring: [],
    game: {
      xp: 0,
      level: 1,
      streakDays: 0,
      ownedItems: [],
      equipped: { head: null, face: null, neck: null },
      boss: null,
    },
    settings: { monthlyBudgetCents: 0 },
  };
}

async function render(stored: StoreData) {
  const bridge: StorageBridge = {
    seed: false,
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: bridge },
      { provide: SEED_ENABLED, useValue: false },
    ],
  });
  await TestBed.inject(Store).init();
  const fixture = TestBed.createComponent(AnnualView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const text = (id: string) =>
    root.querySelector(`[data-testid=${id}]`)!.textContent!.replace(/\s/g, ' ').trim();
  const click = async (id: string) => {
    root.querySelector<HTMLElement>(`[data-testid=${id}]`)!.click();
    await fixture.whenStable();
  };
  return { fixture, root, text, click };
}

describe('AnnualView', () => {
  const year = new Date().getFullYear();
  const month = new Date().getMonth() + 1;
  const categories = [cat('food', 20000), cat('fun', 10000)];

  it('shows total, average over elapsed months and the monthly budget', async () => {
    const { text } = await render(
      data([tx('1', 'food', `${year}-01-10`, 100000 * month)], categories),
    );
    expect(text('year')).toBe(String(year));
    expect(text('total')).toBe(`${(month * 1000).toLocaleString('de-DE')} €`);
    expect(text('average')).toBe('1.000 €');
    expect(text('budget')).toContain('300');
  });

  it('changes the year and shows zeros for a year without transactions', async () => {
    const { text, click } = await render(
      data([tx('1', 'food', `${year}-01-10`, 5000)], categories),
    );
    await click('prev-year');
    expect(text('year')).toBe(String(year - 1));
    expect(text('total')).toBe('0 €');
    expect(text('average')).toBe('0 €');
    await click('next-year');
    await click('next-year');
    expect(text('year')).toBe(String(year + 1));
    expect(text('average')).toBe('0 €');
  });
});

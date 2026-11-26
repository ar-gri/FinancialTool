import { TestBed } from '@angular/core/testing';
import { StoreData } from '../data/model';
import { SEED_ENABLED, seedData } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { CategoriesView } from './categories-view';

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
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(CategoriesView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { store, fixture, root };
}

describe('CategoriesView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('renders a card per category with icon, name, color and spend of the current month', async () => {
    const { root } = await render(seedData());
    const cards = root.querySelectorAll<HTMLElement>('[data-testid=category-card]');
    expect(cards.length).toBe(7);
    const groceries = cards[1];
    expect(groceries.textContent).toContain('菜');
    expect(groceries.textContent).toContain('Groceries');
    expect(groceries.textContent).toContain('412');
    expect(groceries.querySelector<HTMLElement>('.tile')!.style.background).toBe(
      'rgb(246, 178, 107)',
    );
  });

  it('ignores spend from other months', async () => {
    vi.setSystemTime(new Date('2026-10-05T12:00:00'));
    const { root } = await render(seedData());
    const spent = root.querySelectorAll('[data-testid=category-spent]');
    expect([...spent].every((e) => e.textContent!.replace(/\s/g, '') === '0€')).toBe(true);
  });

  it('shows the new-category tile after the cards', async () => {
    const { root } = await render(seedData());
    expect(root.querySelector('[data-testid=new-category]')!.textContent).toContain('New category');
  });
});

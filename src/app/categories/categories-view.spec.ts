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

  describe('editor', () => {
    const q = (root: HTMLElement, id: string) =>
      root.querySelector<HTMLElement>(`[data-testid=${id}]`)!;
    const typeName = async (
      fixture: { whenStable(): Promise<unknown> },
      root: HTMLElement,
      v: string,
    ) => {
      const input = root.querySelector<HTMLInputElement>('#category-name')!;
      input.value = v;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };

    it('offers 8 colors and 12 icons', async () => {
      const { fixture, root } = await render(seedData());
      q(root, 'new-category').click();
      await fixture.whenStable();
      expect(root.querySelectorAll('[data-testid=swatch]').length).toBe(8);
      expect(root.querySelectorAll('[data-testid=glyph]').length).toBe(12);
    });

    it('updates the preview while editing', async () => {
      const { fixture, root } = await render(seedData());
      root.querySelectorAll<HTMLElement>('[data-testid=category-card]')[1].click();
      await fixture.whenStable();
      expect(q(root, 'preview-name').textContent).toBe('Groceries');
      await typeName(fixture, root, 'Food');
      root.querySelectorAll<HTMLElement>('[data-testid=glyph]')[2].click();
      root.querySelectorAll<HTMLElement>('[data-testid=swatch]')[5].click();
      await fixture.whenStable();
      expect(q(root, 'preview-name').textContent).toBe('Food');
      expect(q(root, 'preview-icon').textContent).toBe('家');
      expect(q(root, 'preview-icon').style.background).toBe('rgb(158, 214, 238)');
    });

    it('saves renamed, recolored and re-iconed category without touching the store before', async () => {
      const { store, fixture, root } = await render(seedData());
      root.querySelectorAll<HTMLElement>('[data-testid=category-card]')[1].click();
      await fixture.whenStable();
      await typeName(fixture, root, 'Food');
      root.querySelectorAll<HTMLElement>('[data-testid=glyph]')[2].click();
      await fixture.whenStable();
      expect(store.categories()[1].name).toBe('Groceries');
      q(root, 'save').click();
      await fixture.whenStable();
      expect(store.categories()[1]).toMatchObject({ id: 'groceries', name: 'Food', icon: '家' });
      expect(root.querySelector('[data-testid=editor]')).toBeNull();
    });

    it('creates a category from the new tile', async () => {
      const { store, fixture, root } = await render(seedData());
      q(root, 'new-category').click();
      await fixture.whenStable();
      expect((q(root, 'save') as HTMLButtonElement).disabled).toBe(true);
      await typeName(fixture, root, 'Pets');
      root.querySelectorAll<HTMLElement>('[data-testid=glyph]')[10].click();
      await fixture.whenStable();
      q(root, 'save').click();
      await fixture.whenStable();
      expect(store.categories().at(-1)).toMatchObject({ name: 'Pets', icon: '猫' });
      expect(store.categories().length).toBe(8);
    });

    it('cancel discards the draft', async () => {
      const { store, fixture, root } = await render(seedData());
      const before = store.data();
      q(root, 'new-category').click();
      await fixture.whenStable();
      await typeName(fixture, root, 'Pets');
      q(root, 'cancel').click();
      await fixture.whenStable();
      expect(store.data()).toBe(before);
      expect(root.querySelector('[data-testid=editor]')).toBeNull();
    });
  });
});

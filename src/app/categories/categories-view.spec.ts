import { TestBed } from '@angular/core/testing';
import { StoreData } from '../data/model';
import { seedData } from '../data/test-data';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { CategoriesView } from './categories-view';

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
    expect(groceries.querySelector('app-icon')!.getAttribute('data-icon')).toBe('cart');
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

  it('follows the month selected in the store', async () => {
    const { root, store, fixture } = await render(seedData());
    const groceries = () =>
      root.querySelectorAll('[data-testid=category-card]')[1].textContent!.replace(/\s/g, '');
    expect(groceries()).toContain('412');
    store.stepMonth(-1);
    await fixture.whenStable();
    expect(groceries()).not.toContain('412');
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

    it('offers 24 colors, a custom color and 36 icons', async () => {
      const { fixture, root } = await render(seedData());
      q(root, 'new-category').click();
      await fixture.whenStable();
      expect(root.querySelectorAll('[data-testid=swatch]').length).toBe(24);
      expect(root.querySelector('[data-testid=custom-color]')).toBeTruthy();
      expect(root.querySelectorAll('[data-testid=glyph]').length).toBe(36);
    });

    it('opens the editor as a dialog and closes it on Escape', async () => {
      const { fixture, root } = await render(seedData());
      q(root, 'new-category').click();
      await fixture.whenStable();
      expect(q(root, 'editor').getAttribute('aria-modal')).toBe('true');
      q(root, 'editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await fixture.whenStable();
      expect(root.querySelector('[data-testid=editor]')).toBeNull();
    });

    it('saves a custom color picked with the color input', async () => {
      const { store, fixture, root } = await render(seedData());
      root.querySelectorAll<HTMLElement>('[data-testid=category-card]')[1].click();
      await fixture.whenStable();
      const input = q(root, 'custom-color') as HTMLInputElement;
      input.value = '#123456';
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(q(root, 'preview-icon').style.background).toBe('rgb(18, 52, 86)');
      expect(q(root, 'custom-swatch').classList).toContain('chosen');
      q(root, 'save').click();
      await fixture.whenStable();
      expect(store.categories()[1].color).toBe('#123456');
    });

    it('updates the preview while editing', async () => {
      const { fixture, root } = await render(seedData());
      root.querySelectorAll<HTMLElement>('[data-testid=category-card]')[1].click();
      await fixture.whenStable();
      expect(q(root, 'preview-name').textContent).toBe('Groceries');
      await typeName(fixture, root, 'Food');
      expect(root.querySelectorAll('[data-testid=glyph]')[2].getAttribute('aria-label')).toBe(
        'Home',
      );
      root.querySelectorAll<HTMLElement>('[data-testid=glyph]')[2].click();
      root.querySelectorAll<HTMLElement>('[data-testid=swatch]')[5].click();
      await fixture.whenStable();
      expect(q(root, 'preview-name').textContent).toBe('Food');
      expect(q(root, 'preview-icon').querySelector('app-icon')!.getAttribute('data-icon')).toBe(
        'home',
      );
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
      expect(store.categories()[1]).toMatchObject({ id: 'groceries', name: 'Food', icon: 'home' });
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
      expect((q(root, 'save') as HTMLButtonElement).disabled).toBe(true);
      q(root, 'cost-fixed').click();
      await fixture.whenStable();
      expect((q(root, 'save') as HTMLButtonElement).disabled).toBe(false);
      q(root, 'save').click();
      await fixture.whenStable();
      expect(store.categories().at(-1)).toMatchObject({
        name: 'Pets',
        icon: 'paw',
        variable: false,
      });
      expect(store.categories().length).toBe(8);
    });

    it('shows the cost type of an existing category and saves a change', async () => {
      const { store, fixture, root } = await render(seedData());
      root.querySelectorAll<HTMLElement>('[data-testid=category-card]')[1].click();
      await fixture.whenStable();
      expect(q(root, 'cost-variable').getAttribute('aria-pressed')).toBe('true');
      q(root, 'cost-fixed').click();
      await fixture.whenStable();
      q(root, 'save').click();
      await fixture.whenStable();
      expect(store.categories()[1].variable).toBe(false);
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

  describe('delete', () => {
    const q = (root: HTMLElement, id: string) =>
      root.querySelector<HTMLElement>(`[data-testid=${id}]`)!;
    const open = async (
      fixture: { whenStable(): Promise<unknown> },
      root: HTMLElement,
      i: number,
    ) => {
      root.querySelectorAll<HTMLElement>('[data-testid=category-card]')[i].click();
      await fixture.whenStable();
    };

    it('deletes an unused category without asking', async () => {
      const { store, fixture, root } = await render(seedData());
      const id = store.addCategory({ name: 'Empty', icon: '花', color: '#fff' })!;
      await fixture.whenStable();
      await open(fixture, root, 7);
      q(root, 'delete').click();
      await fixture.whenStable();
      expect(store.categories().some((c) => c.id === id)).toBe(false);
      expect(root.querySelector('[data-testid=move-prompt]')).toBeNull();
    });

    it('asks where to move income when only income uses the category', async () => {
      const { store, fixture, root } = await render(seedData());
      const id = store.addCategory({ name: 'Salary', icon: '給', color: '#fff' })!;
      store.addIncome({ amountCents: 1000, categoryId: id, date: '2026-11-01', note: '' });
      await fixture.whenStable();
      await open(fixture, root, 7);
      q(root, 'delete').click();
      await fixture.whenStable();
      expect(q(root, 'move-prompt')).toBeTruthy();
      expect(store.categories().some((c) => c.id === id)).toBe(true);
    });

    it('asks where to move transactions and moves them', async () => {
      const { store, fixture, root } = await render(seedData());
      await open(fixture, root, 6); // Health
      q(root, 'delete').click();
      await fixture.whenStable();
      expect(q(root, 'move-prompt')).toBeTruthy();
      expect(store.categories().length).toBe(7);
      const select = root.querySelector<HTMLSelectElement>('#move-target')!;
      expect([...select.options].some((o) => o.value === 'health')).toBe(false);
      select.value = 'dining';
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      q(root, 'confirm-delete').click();
      await fixture.whenStable();
      expect(store.categories().some((c) => c.id === 'health')).toBe(false);
      expect(store.transactions().some((t) => t.categoryId === 'health')).toBe(false);
      expect(
        store.transactions().some((t) => t.note === 'Zahnarzt' && t.categoryId === 'dining'),
      ).toBe(true);
      expect(root.querySelector('[data-testid=editor]')).toBeNull();
    });

    it('Back keeps the category', async () => {
      const { store, fixture, root } = await render(seedData());
      await open(fixture, root, 6);
      q(root, 'delete').click();
      await fixture.whenStable();
      root.querySelector<HTMLElement>('[data-testid=move-prompt] .secondary')!.click();
      await fixture.whenStable();
      expect(root.querySelector('[data-testid=move-prompt]')).toBeNull();
      expect(store.categories().length).toBe(7);
    });

    it('closes the move prompt when starting a new category', async () => {
      const { fixture, root } = await render(seedData());
      await open(fixture, root, 6);
      q(root, 'delete').click();
      await fixture.whenStable();
      q(root, 'new-category').click();
      await fixture.whenStable();
      expect(root.querySelector('[data-testid=move-prompt]')).toBeNull();
    });

    it('closes the move prompt when the form is submitted', async () => {
      const { fixture, root } = await render(seedData());
      await open(fixture, root, 6);
      q(root, 'delete').click();
      await fixture.whenStable();
      q(root, 'save').click();
      await fixture.whenStable();
      q(root, 'new-category').click();
      await fixture.whenStable();
      expect(root.querySelector('[data-testid=move-prompt]')).toBeNull();
    });

    it('disables delete for the last category', async () => {
      const { store, fixture, root } = await render(seedData());
      store.update((d) => ({ ...d, categories: d.categories.slice(0, 1) }));
      await fixture.whenStable();
      await open(fixture, root, 0);
      expect((q(root, 'delete') as HTMLButtonElement).disabled).toBe(true);
    });
  });
});

describe('CategoriesView in German', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  it('shows German texts', async () => {
    const { root, fixture } = await render(seedData());
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=new-category]')?.textContent).toContain(
      'Neue Kategorie',
    );
  });
});

describe('CategoriesView keywords', () => {
  const q = (root: HTMLElement, id: string) =>
    root.querySelector<HTMLElement>(`[data-testid=${id}]`)!;
  const words = (root: HTMLElement) =>
    [...root.querySelectorAll<HTMLInputElement>('[data-testid=keyword-input]')].map((i) => i.value);

  async function openCard(index: number) {
    const view = await render(seedData());
    view.root.querySelectorAll<HTMLElement>('[data-testid=category-card]')[index].click();
    await view.fixture.whenStable();
    return view;
  }

  it('lists the keywords of the opened category', async () => {
    const { root } = await openCard(1); // Groceries
    expect(words(root)).toContain('rewe');
    expect(words(root)).not.toContain('lieferando');
  });

  it('adds a keyword with the button and with Enter', async () => {
    const { root, fixture, store } = await openCard(1);
    const input = q(root, 'keyword-new') as HTMLInputElement;
    input.value = 'Hofladen';
    q(root, 'keyword-add').click();
    await fixture.whenStable();
    expect(words(root)).toContain('hofladen');
    expect(input.value).toBe('');
    input.value = 'bioland';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
    expect(store.categoryKeywords()['groceries']).toContain('bioland');
  });

  it('says so when a keyword already belongs to a category', async () => {
    const { root, fixture, store } = await openCard(1);
    (q(root, 'keyword-new') as HTMLInputElement).value = 'lieferando';
    q(root, 'keyword-add').click();
    await fixture.whenStable();
    expect(q(root, 'keyword-rejected')).toBeTruthy();
    expect(store.categoryKeywords()['groceries']).not.toContain('lieferando');
  });

  it('edits and removes a keyword', async () => {
    const { root, fixture, store } = await openCard(1);
    const first = root.querySelector<HTMLInputElement>('[data-testid=keyword-input]')!;
    const old = first.value;
    first.value = 'Neuer Laden';
    first.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(store.categoryKeywords()['groceries']).toContain('neuer laden');
    expect(store.categoryKeywords()['groceries']).not.toContain(old);
    q(root, 'keyword-remove').click();
    await fixture.whenStable();
    expect(store.categoryKeywords()['groceries']).not.toContain('neuer laden');
  });

  it('puts the old word back when an edit is rejected', async () => {
    const { root, fixture } = await openCard(1);
    const first = root.querySelector<HTMLInputElement>('[data-testid=keyword-input]')!;
    const old = first.value;
    first.value = '   ';
    first.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(first.value).toBe(old);
  });

  describe('after deleting a category', () => {
    async function deleteHealth() {
      const view = await openCard(6); // Health
      const { root, fixture } = view;
      q(root, 'delete').click();
      await fixture.whenStable();
      (root.querySelector('#move-target') as HTMLSelectElement).value = 'dining';
      (root.querySelector('#move-target') as HTMLSelectElement).dispatchEvent(new Event('change'));
      q(root, 'confirm-delete').click();
      await fixture.whenStable();
      return view;
    }

    it('keeps the keywords and opens a dialog that lists them', async () => {
      const { root, store } = await deleteHealth();
      expect(q(root, 'orphan-dialog')).toBeTruthy();
      const listed = [...root.querySelectorAll('[data-testid=orphan-word]')].map((e) =>
        e.textContent!.trim(),
      );
      expect(listed).toContain('apotheke');
      expect(listed).toEqual(store.orphanKeywords());
    });

    it('removes all keywords', async () => {
      const { root, fixture, store } = await deleteHealth();
      q(root, 'orphan-remove-all').click();
      await fixture.whenStable();
      expect(store.orphanKeywords()).toEqual([]);
      expect(root.querySelector('[data-testid=orphan-dialog]')).toBeNull();
      expect(root.querySelector('[data-testid=orphan-open]')).toBeNull();
    });

    it('moves all keywords to the chosen category', async () => {
      const { root, fixture, store } = await deleteHealth();
      const select = q(root, 'orphan-move-target') as HTMLSelectElement;
      select.value = 'leisure';
      select.dispatchEvent(new Event('change'));
      q(root, 'orphan-move-all').click();
      await fixture.whenStable();
      expect(store.orphanKeywords()).toEqual([]);
      expect(store.categoryKeywords()['leisure']).toContain('apotheke');
    });

    it('assigns keywords one by one and closes after the last one', async () => {
      const { root, fixture, store } = await deleteHealth();
      const total = store.orphanKeywords().length;
      const assign = () => q(root, 'orphan-assign') as HTMLSelectElement;
      assign().value = 'groceries';
      assign().dispatchEvent(new Event('change'));
      await fixture.whenStable();
      expect(store.categoryKeywords()['groceries']).toContain('apotheke');
      expect(store.orphanKeywords().length).toBe(total - 1);
      for (let i = 1; i < total; i++) {
        assign().value = '__remove__';
        assign().dispatchEvent(new Event('change'));
        await fixture.whenStable();
      }
      expect(store.orphanKeywords()).toEqual([]);
      expect(root.querySelector('[data-testid=orphan-dialog]')).toBeNull();
    });

    it('can be postponed and reopened from the button', async () => {
      const { root, fixture, store } = await deleteHealth();
      q(root, 'orphan-later').click();
      await fixture.whenStable();
      expect(root.querySelector('[data-testid=orphan-dialog]')).toBeNull();
      expect(store.orphanKeywords().length).toBeGreaterThan(0);
      q(root, 'orphan-open').click();
      await fixture.whenStable();
      expect(q(root, 'orphan-dialog')).toBeTruthy();
    });
  });
});

describe('CategoriesView category names', () => {
  it('warns and blocks saving when the name belongs to another category', async () => {
    const { root, fixture, store } = await render(seedData());
    root.querySelector<HTMLElement>('[data-testid=new-category]')!.click();
    await fixture.whenStable();
    const input = root.querySelector<HTMLInputElement>('#category-name')!;
    input.value = ' dining ';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(root.querySelector('[data-testid=name-taken]')).toBeTruthy();
    expect(root.querySelector<HTMLButtonElement>('[data-testid=save]')!.disabled).toBe(true);
    input.value = 'Pets';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(root.querySelector('[data-testid=name-taken]')).toBeNull();
    expect(root.querySelector<HTMLButtonElement>('[data-testid=save]')!.disabled).toBe(true);
    root.querySelector<HTMLElement>('[data-testid=cost-variable]')!.click();
    await fixture.whenStable();
    expect(root.querySelector<HTMLButtonElement>('[data-testid=save]')!.disabled).toBe(false);
    expect(store.categories().length).toBe(7);
  });
});

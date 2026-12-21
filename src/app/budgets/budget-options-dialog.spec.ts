import { TestBed } from '@angular/core/testing';
import { Category } from '../data/model';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { seedData } from '../data/test-data';
import { BudgetOptionsDialog } from './budget-options-dialog';

async function open(categoryId: string | null = 'groceries') {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(seedData()),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: bridge }] });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(BudgetOptionsDialog);
  fixture.componentRef.setInput('categoryId', categoryId);
  fixture.componentRef.setInput('month', '2026-11');
  const closed = vi.fn();
  fixture.componentInstance.closed.subscribe(closed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const el = <T extends HTMLElement>(id: string) => root.querySelector<T>(`[data-testid=${id}]`)!;
  const category = (): Category => store.categories().find((c) => c.id === categoryId)!;
  const click = (id: string) => {
    el(id).click();
    fixture.detectChanges();
  };
  return { store, fixture, root, el, closed, category, click };
}

function type(input: HTMLInputElement, value: string, key = 'Enter') {
  input.value = value;
  input.dispatchEvent(new KeyboardEvent('keydown', { key }));
}

describe('BudgetOptionsDialog', () => {
  it('saves a typed limit on Enter and removes it when emptied', async () => {
    const { el, category, fixture } = await open();
    type(el<HTMLInputElement>('limit-input'), '123,50');
    expect(category().monthlyLimitCents).toBe(12350);
    type(el<HTMLInputElement>('limit-input'), '');
    expect(category().monthlyLimitCents).toBeNull();
    fixture.detectChanges();
    expect(el('limit-error')).toBeNull();
  });

  it('keeps the limit and shows an error for invalid input', async () => {
    const { el, category, fixture } = await open();
    const before = category().monthlyLimitCents;
    type(el<HTMLInputElement>('limit-input'), 'abc');
    await fixture.whenStable();
    expect(category().monthlyLimitCents).toBe(before);
    expect(el('limit-error')).not.toBeNull();
  });

  it('switches between variable and fixed cost', async () => {
    const { el, category, fixture } = await open();
    el('cost-fixed').click();
    await fixture.whenStable();
    expect(category().variable).toBe(false);
    expect(el('cost-fixed').getAttribute('aria-pressed')).toBe('true');
    el('cost-variable').click();
    expect(category().variable).toBe(true);
  });

  it('shows a default-named Rent category as fixed', async () => {
    const { el, root } = await open('rent');
    expect(el('cost-fixed').getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('[data-testid=cost-variable]')!.getAttribute('aria-pressed')).toBe(
      'false',
    );
  });

  it('toggles carry-over and offers the reset only while it is on', async () => {
    const { el, category, fixture } = await open();
    expect(el('rollover-reset')).toBeNull();
    el<HTMLInputElement>('rollover-toggle').click();
    await fixture.whenStable();
    expect(category().rollover).toBe(true);
    el('rollover-reset').click();
    expect(category().rolloverResetMonth).toBe('2026-11');
  });

  it('saves the warning share, restores the default when empty and rejects bad values', async () => {
    const { el, category, fixture } = await open();
    type(el<HTMLInputElement>('warning-input'), '65');
    expect(category().warningPercent).toBe(65);
    type(el<HTMLInputElement>('warning-input'), '120');
    await fixture.whenStable();
    expect(category().warningPercent).toBe(65);
    expect(el('warning-error')).not.toBeNull();
    type(el<HTMLInputElement>('warning-input'), '');
    expect(category().warningPercent).toBeUndefined();
  });

  it('pauses and resumes the budget', async () => {
    const { el, category } = await open();
    el<HTMLInputElement>('pause-toggle').click();
    expect(category().paused).toBe(true);
    el<HTMLInputElement>('pause-toggle').click();
    expect(category().paused).toBe(false);
  });

  it('closes on Escape, backdrop click and Done, but not on a click inside', async () => {
    const { el, closed } = await open();
    el('budget-options-dialog').click();
    expect(closed).not.toHaveBeenCalled();
    el('budget-options-dialog').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    el('budget-options-backdrop').click();
    el('budget-options-close').click();
    expect(closed).toHaveBeenCalledTimes(3);
  });

  it('closes when the category is deleted while open', async () => {
    const { store, fixture, closed } = await open('groceries');
    store.deleteCategory('groceries', 'rent');
    await fixture.whenStable();
    expect(closed).toHaveBeenCalled();
  });

  it('deletes the budget after choosing a target, default Other', async () => {
    const { el, store, fixture, closed } = await open('health');
    const words = store.categoryKeywords()['health'];
    store.addCategory({ name: 'Sonstiges', icon: 'more', color: '#fff', variable: true });
    await fixture.whenStable();
    el('delete-budget').click();
    await fixture.whenStable();
    const target = el<HTMLSelectElement>('delete-target');
    const chosen = store.categories().find((c) => c.id === target.value)!;
    expect(['other', 'sonstiges']).toContain(chosen.name.toLowerCase());
    el('delete-confirm').click();
    expect(store.categories().some((c) => c.id === 'health')).toBe(false);
    expect(store.categoryKeywords()[chosen.id]).toEqual(expect.arrayContaining(words));
    expect(store.orphanKeywords()).toEqual([]);
    expect(closed).toHaveBeenCalled();
  });

  describe('tabs', () => {
    it('shows two tabs and starts on the budget tab', async () => {
      const { el, root } = await open();
      const tabs = root.querySelectorAll('[role=tab]');
      expect(tabs.length).toBe(2);
      expect(el('tab-budget').getAttribute('aria-selected')).toBe('true');
      expect(el('tab-category').getAttribute('aria-selected')).toBe('false');
      expect(el('limit-input')).not.toBeNull();
      // Not built until the tab is first shown, so the dialog opens fast.
      expect(el('category-tab')).toBeNull();
    });

    describe('swipe', () => {
      function swipe(target: Element, from: [number, number], to: [number, number]): void {
        const fire = (type: string, [x, y]: [number, number]) => {
          const event = new Event(type, { bubbles: true, cancelable: true });
          const point = [{ clientX: x, clientY: y }];
          Object.assign(event, {
            touches: type === 'touchend' ? [] : point,
            changedTouches: point,
          });
          target.dispatchEvent(event);
        };
        fire('touchstart', from);
        fire('touchmove', to);
        fire('touchend', to);
      }
      const selected = (el: (id: string) => HTMLElement) =>
        el('tab-category').getAttribute('aria-selected') === 'true' ? 'category' : 'budget';

      it('switches to the category tab on a swipe left and back on a swipe right', async () => {
        const { el, fixture, root } = await open();
        const panel = root.querySelector('#budget-options-panel')!;
        swipe(panel, [250, 100], [100, 105]);
        fixture.detectChanges();
        expect(selected(el)).toBe('category');
        swipe(panel, [100, 100], [250, 95]);
        fixture.detectChanges();
        expect(selected(el)).toBe('budget');
      });

      it('does nothing past the first tab', async () => {
        const { el, fixture, root } = await open();
        swipe(root.querySelector('#budget-options-panel')!, [100, 100], [250, 100]);
        fixture.detectChanges();
        expect(selected(el)).toBe('budget');
      });

      it('ignores a mostly vertical drag', async () => {
        const { el, fixture, root } = await open();
        swipe(root.querySelector('#budget-options-panel')!, [250, 100], [150, 300]);
        fixture.detectChanges();
        expect(selected(el)).toBe('budget');
      });

      it('ignores a swipe that starts in a text input', async () => {
        const { el, fixture } = await open();
        swipe(el('limit-input'), [250, 100], [100, 100]);
        fixture.detectChanges();
        expect(selected(el)).toBe('budget');
      });

      it('does not switch tabs while creating', async () => {
        const { el, fixture, root } = await open(null);
        swipe(root.querySelector('#budget-options-panel')!, [250, 100], [100, 100]);
        fixture.detectChanges();
        expect(el('category-tab')).not.toBeNull();
        expect(root.querySelector('[role=tab]')).toBeNull();
      });
    });

    it('moves between tabs with the arrow keys and keeps one tab in the tab order', async () => {
      const { el, fixture } = await open();
      expect(el('tab-budget').tabIndex).toBe(0);
      expect(el('tab-category').tabIndex).toBe(-1);
      el('tab-budget').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      );
      fixture.detectChanges();
      expect(el('tab-category').getAttribute('aria-selected')).toBe('true');
      expect(el('tab-category').tabIndex).toBe(0);
      expect(el('tab-budget').tabIndex).toBe(-1);
    });

    it('edits name, color and icon on the category tab and saves them', async () => {
      const { el, click, category, fixture } = await open();
      click('tab-category');
      expect(el('limit-input')).toBeNull();
      expect(el('category-tab').parentElement!.hidden).toBe(false);
      const name = el<HTMLInputElement>('category-name');
      name.value = 'Supermarket';
      name.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(el('preview-name').textContent).toContain('Supermarket');
      (fixture.nativeElement as HTMLElement)
        .querySelectorAll<HTMLElement>('[data-testid=swatch]')[3]
        .click();
      fixture.detectChanges();
      click('category-save');
      expect(category().name).toBe('Supermarket');
      expect(category().color).not.toBe('');
    });

    it('keeps an unsaved draft when switching tabs', async () => {
      const { el, click, category, fixture } = await open();
      click('tab-category');
      const name = el<HTMLInputElement>('category-name');
      name.value = 'Draft';
      name.dispatchEvent(new Event('input'));
      click('tab-budget');
      click('tab-category');
      expect(el<HTMLInputElement>('category-name').value).toBe('Draft');
      expect(category().name).not.toBe('Draft');
      fixture.detectChanges();
    });

    it('keeps the draft when another setting of the category changes', async () => {
      const { el, click, store, fixture } = await open();
      click('tab-category');
      const name = el<HTMLInputElement>('category-name');
      name.value = 'Draft';
      name.dispatchEvent(new Event('input'));
      click('tab-budget');
      type(el<HTMLInputElement>('limit-input'), '99');
      expect(store.categories().find((c) => c.id === 'groceries')!.monthlyLimitCents).toBe(9900);
      click('tab-category');
      fixture.detectChanges();
      expect(el<HTMLInputElement>('category-name').value).toBe('Draft');
    });

    it('blocks a name that is already taken', async () => {
      const { el, click, store, fixture } = await open();
      click('tab-category');
      const other = store.categories().find((c) => c.id !== 'groceries')!;
      const name = el<HTMLInputElement>('category-name');
      name.value = other.name;
      name.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(el('name-taken')).not.toBeNull();
      expect(el<HTMLButtonElement>('category-save').disabled).toBe(true);
    });

    it('closes cleanly when the category is deleted from the budget tab with a draft open', async () => {
      const { el, click, closed } = await open();
      click('tab-category');
      click('tab-budget');
      click('delete-budget');
      click('delete-confirm');
      expect(closed).toHaveBeenCalled();
    });
  });

  describe('history', () => {
    it('closes on a back navigation', async () => {
      const { closed } = await open();
      window.dispatchEvent(new PopStateEvent('popstate'));
      expect(closed).toHaveBeenCalledTimes(1);
    });

    it('gives back its history entry when closed another way', async () => {
      const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
      const { fixture } = await open();
      fixture.destroy();
      expect(back).toHaveBeenCalledTimes(1);
      back.mockRestore();
    });

    it('does not go back again after a back navigation closed it', async () => {
      const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
      const { fixture } = await open();
      window.dispatchEvent(new PopStateEvent('popstate'));
      fixture.destroy();
      expect(back).not.toHaveBeenCalled();
      back.mockRestore();
    });
  });
});

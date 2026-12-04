import { TestBed } from '@angular/core/testing';
import { Category } from '../data/model';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { seedData } from '../data/test-data';
import { BudgetOptionsDialog } from './budget-options-dialog';

async function open(categoryId = 'groceries') {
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
  return { store, fixture, root, el, closed, category };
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
});

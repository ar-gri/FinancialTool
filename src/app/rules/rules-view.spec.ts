import { TestBed } from '@angular/core/testing';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { RulesView } from './rules-view';

async function render() {
  const data = {
    ...emptyData(),
    categories: [
      { id: 'food', name: 'Food', icon: '食', color: '#fff', monthlyLimitCents: null },
      { id: 'home', name: 'Home', icon: '家', color: '#fff', monthlyLimitCents: null },
    ],
  };
  const bridge: StorageBridge = {
    load: () => Promise.resolve(data),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: bridge }] });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(RulesView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(id: string, from: ParentNode = root) =>
    from.querySelector<T>(`[data-testid=${id}]`);
  const rows = () => [...root.querySelectorAll<HTMLElement>('[data-testid=rule-row]')];
  const texts = () =>
    rows().map((r) => q('rule-text', r)!.textContent!.replace(/\s+/g, ' ').trim());
  async function click(el: HTMLElement | null) {
    el!.click();
    await fixture.whenStable();
  }
  async function type(id: string, value: string) {
    const el = q<HTMLInputElement | HTMLSelectElement>(id)!;
    el.value = value;
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
    await fixture.whenStable();
  }
  /** Adds rules through the store and waits for the view to catch up. */
  async function seed(...texts: string[]) {
    for (const text of texts) store.addRule({ field: 'payee', text, categoryId: 'food' });
    await fixture.whenStable();
  }
  return { store, q, rows, texts, click, type, seed, fixture };
}

describe('RulesView', () => {
  it('shows an empty state without rules', async () => {
    const { q } = await render();
    expect(q('rules-empty')).not.toBeNull();
  });

  it('adds a rule and lists it with its category', async () => {
    const { q, click, type, texts, rows } = await render();
    await click(q('new-rule'));
    await type('field-text', 'REWE');
    await click(q('save-rule'));
    expect(texts()).toEqual(['payee contains “REWE”']);
    expect(q('rule-category', rows()[0])!.textContent).toContain('Food');
    expect(q('editor')).toBeNull();
  });

  it('refuses a blank rule and keeps the editor open', async () => {
    const { q, click, store } = await render();
    await click(q('new-rule'));
    await click(q('save-rule'));
    expect(q('editor-error')).not.toBeNull();
    expect(store.categoryRules()).toEqual([]);
  });

  it('edits a rule in place', async () => {
    const { q, click, type, texts, rows, store, seed } = await render();
    await seed('rewe', 'aldi');
    await click(q('edit-rule', rows()[0]));
    await type('field-field', 'any');
    await type('field-text', 'edeka');
    await type('field-category', 'home');
    await click(q('save-rule'));
    expect(texts()).toEqual(['payee or purpose contains “edeka”', 'payee contains “aldi”']);
    expect(store.categoryRules()[0].categoryId).toBe('home');
  });

  it('reorders rules and disables the moves at the ends', async () => {
    const { q, click, texts, rows, seed } = await render();
    await seed('a', 'b');
    await click(q('rule-down', rows()[0]));
    expect(texts()).toEqual(['payee contains “b”', 'payee contains “a”']);
    expect(q<HTMLButtonElement>('rule-up', rows()[0])!.disabled).toBe(true);
    expect(q<HTMLButtonElement>('rule-down', rows()[1])!.disabled).toBe(true);
  });

  it('deletes a rule only after confirmation', async () => {
    const { q, click, rows, store, seed } = await render();
    await seed('a');
    await click(q('delete-rule', rows()[0]));
    expect(store.categoryRules().length).toBe(1);
    await click(q('confirm-delete'));
    expect(store.categoryRules()).toEqual([]);
  });

  it('shows the rules in German', async () => {
    const { seed, texts, fixture } = await render();
    await seed('rewe');
    TestBed.inject(I18n).setLanguage('de');
    await fixture.whenStable();
    expect(texts()).toEqual(['Empfänger enthält „rewe“']);
  });

  afterEach(() => TestBed.inject(I18n).setLanguage('en'));
});

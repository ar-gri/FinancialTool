import { TestBed } from '@angular/core/testing';
import { SEED_ENABLED } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { AddExpenseDialog } from './add-expense-dialog';
import { ExpenseDialog } from './expense-dialog';

async function render() {
  const bridge: StorageBridge = {
    seed: false,
    load: () => Promise.resolve(null),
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
  const dialog = TestBed.inject(ExpenseDialog);
  const fixture = TestBed.createComponent(AddExpenseDialog);
  const root = fixture.nativeElement as HTMLElement;

  const q = <T extends HTMLElement>(testId: string) =>
    root.querySelector<T>(`[data-testid="${testId}"]`);
  const type = async (testId: string, value: string) => {
    const input = q<HTMLInputElement>(testId)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const open = async () => {
    dialog.show();
    await fixture.whenStable();
  };
  return { store, dialog, fixture, root, q, type, open };
}

describe('AddExpenseDialog', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 26, 12));
  });
  afterEach(() => vi.useRealTimers());

  it('renders nothing while closed', async () => {
    const { q, fixture } = await render();
    await fixture.whenStable();
    expect(q('expense-dialog')).toBeNull();
  });

  it('opens with an empty amount, today as date and the first category chosen', async () => {
    const { q, root, open, store } = await render();
    await open();
    expect(q<HTMLInputElement>('amount')!.value).toBe('');
    expect(q<HTMLInputElement>('date')!.value).toBe('2026-11-26');
    expect(q<HTMLButtonElement>('save')!.disabled).toBe(true);
    const chips = root.querySelectorAll('[data-testid="chip"]');
    expect(chips.length).toBe(store.categories().length);
    expect([...chips].filter((c) => c.getAttribute('aria-checked') === 'true').length).toBe(1);
    expect(chips[0].getAttribute('aria-checked')).toBe('true');
  });

  it('selects exactly one category chip at a time', async () => {
    const { root, open, fixture } = await render();
    await open();
    const chips = root.querySelectorAll<HTMLButtonElement>('[data-testid="chip"]');
    chips[2].click();
    await fixture.whenStable();
    const checked = [...chips].map((c) => c.getAttribute('aria-checked'));
    expect(checked.filter((v) => v === 'true').length).toBe(1);
    expect(checked[2]).toBe('true');
  });

  it('keeps Save disabled and shows an error for invalid or zero amounts', async () => {
    const { q, type, open } = await render();
    await open();
    for (const text of ['abc', '0', '0,00', '-3', '1,234,56']) {
      await type('amount', text);
      expect(q<HTMLButtonElement>('save')!.disabled, text).toBe(true);
      expect(q('amount-error'), text).toBeTruthy();
    }
    await type('amount', '12,5');
    expect(q<HTMLButtonElement>('save')!.disabled).toBe(false);
    expect(q('amount-error')).toBeNull();
  });

  it('saves comma and dot amounts, with note and chosen date, and closes', async () => {
    const { q, type, open, store, dialog } = await render();
    await open();
    await type('amount', '23,40');
    await type('note', ' Lunch with Anna ');
    await type('date', '2026-11-20');
    q<HTMLButtonElement>('save')!.click();
    await Promise.resolve();
    expect(store.transactions()).toMatchObject([
      {
        amountCents: 2340,
        categoryId: store.categories()[0].id,
        date: '2026-11-20',
        note: 'Lunch with Anna',
        source: 'manual',
      },
    ]);
    expect(dialog.isOpen()).toBe(false);

    await open();
    await type('amount', '7.5');
    q<HTMLButtonElement>('save')!.click();
    expect(store.transactions()[1].amountCents).toBe(750);
  });

  it('saves without a note and does not save an invalid form', async () => {
    const { q, type, open, store, dialog } = await render();
    await open();
    q<HTMLFormElement>('expense-dialog')!.requestSubmit();
    expect(store.transactions()).toEqual([]);
    expect(dialog.isOpen()).toBe(true);
    await type('amount', '5');
    q<HTMLFormElement>('expense-dialog')!.requestSubmit();
    expect(store.transactions()[0].note).toBe('');
  });

  it('starts blank again when reopened', async () => {
    const { q, type, open, dialog, fixture } = await render();
    await open();
    await type('amount', '9');
    await type('note', 'x');
    dialog.hide();
    await fixture.whenStable();
    await open();
    expect(q<HTMLInputElement>('amount')!.value).toBe('');
    expect(q<HTMLInputElement>('note')!.value).toBe('');
  });

  describe('closing', () => {
    it('closes on the close button', async () => {
      const { q, open, dialog, fixture } = await render();
      await open();
      q<HTMLButtonElement>('close')!.click();
      await fixture.whenStable();
      expect(dialog.isOpen()).toBe(false);
      expect(q('expense-dialog')).toBeNull();
    });

    it('closes on a backdrop click but not on a click inside the panel', async () => {
      const { q, open, dialog, fixture } = await render();
      await open();
      q('expense-dialog')!.click();
      q<HTMLInputElement>('amount')!.click();
      expect(dialog.isOpen()).toBe(true);
      q('backdrop')!.click();
      await fixture.whenStable();
      expect(dialog.isOpen()).toBe(false);
    });

    it('closes on Escape without saving, and ignores Escape while closed', async () => {
      const { q, type, open, dialog, fixture, store } = await render();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(dialog.isOpen()).toBe(false);
      await open();
      await type('amount', '5');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await fixture.whenStable();
      expect(dialog.isOpen()).toBe(false);
      expect(q('expense-dialog')).toBeNull();
      expect(store.transactions()).toEqual([]);
    });
  });
});

import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { STORAGE, StorageBridge } from '../data/storage';
import { defaultCategories } from '../data/seed';
import { emptyData, Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { GameEvents } from '../mascot/game-events';
import { CaptureResult, ReceiptCamera } from '../platform/capacitor-camera';
import { ReceiptReader } from '../platform/receipt-ocr';
import { AddExpenseDialog } from './add-expense-dialog';
import { ExpenseDialog } from './expense-dialog';

async function render(
  saveReceipt?: StorageBridge['saveReceipt'],
  camera?: ReceiptCamera,
  receiptReader?: ReceiptReader,
) {
  const bridge: StorageBridge = {
    load: () => Promise.resolve({ ...emptyData(), categories: defaultCategories() }),
    save: () => Promise.resolve(),
    saveReceipt,
    camera,
    receiptReader,
  };
  TestBed.configureTestingModule({
    providers: [{ provide: STORAGE, useValue: bridge }],
  });
  const store = TestBed.inject(Store);
  await store.init();
  const dialog = TestBed.inject(ExpenseDialog);
  const fixture = TestBed.createComponent(AddExpenseDialog);
  const root = fixture.nativeElement as HTMLElement;

  const q = <T extends HTMLElement>(testId: string) =>
    root.querySelector<T>(`[data-testid="${testId}"]`);
  const type = async (testId: string, value: string) => {
    if (testId === 'date') {
      fixture.debugElement.query(By.css('[data-testid=date]')).componentInstance.value.set(value);
      await fixture.whenStable();
      return;
    }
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
    const { q, root, open, store, fixture } = await render();
    await open();
    expect(q<HTMLInputElement>('amount')!.value).toBe('');
    expect(fixture.debugElement.query(By.css('[data-testid=date]')).componentInstance.value()).toBe(
      '2026-11-26',
    );
    expect(q<HTMLButtonElement>('save')!.disabled).toBe(true);
    const chips = root.querySelectorAll('[data-testid="chip"]');
    expect(chips.length).toBe(store.categories().length);
    expect([...chips].filter((c) => c.getAttribute('aria-checked') === 'true').length).toBe(1);
    expect(chips[0].getAttribute('aria-checked')).toBe('true');
  });

  it('asks for the decimal keypad on the amount and a text keyboard on the note', async () => {
    const { q, open } = await render();
    await open();
    expect(q<HTMLInputElement>('amount')!.inputMode).toBe('decimal');
    expect(q<HTMLInputElement>('amount')!.autocomplete).toBe('off');
    expect(q<HTMLInputElement>('note')!.inputMode).toBe('text');
    expect(q<HTMLInputElement>('note')!.autocomplete).toBe('off');
  });

  it('tells the user to add a category first when there is none, and cannot save', async () => {
    const { q, open, store, type } = await render();
    store.update((d) => ({ ...d, categories: [] }));
    await open();
    await type('amount', '5');
    expect(q('no-categories')).not.toBeNull();
    expect(q<HTMLButtonElement>('save')!.disabled).toBe(true);
  });

  it('hides the no-category hint when categories exist', async () => {
    const { q, open } = await render();
    await open();
    expect(q('no-categories')).toBeNull();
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

  it('raises an expense-added game event only for a saved expense', async () => {
    const { q, type, open } = await render();
    const events = TestBed.inject(GameEvents);
    await open();
    q<HTMLFormElement>('expense-dialog')!.requestSubmit();
    expect(events.latest()).toBeNull();
    await type('amount', '5');
    q<HTMLFormElement>('expense-dialog')!.requestSubmit();
    expect(events.latest()?.kind).toBe('expense-added');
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

    it('closes when the sheet is swiped down, but not when the form is scrolled', async () => {
      const { q, open, dialog, fixture } = await render();
      const touch = (target: HTMLElement, type: string, clientY: number) => {
        const event = new Event(type, { bubbles: true });
        Object.assign(event, { touches: type === 'touchend' ? [] : [{ clientY }] });
        target.dispatchEvent(event);
      };
      await open();
      const form = q('expense-dialog')!;
      // A scrolled form keeps the gesture for scrolling.
      Object.defineProperty(form, 'scrollTop', { value: 30, configurable: true });
      touch(form, 'touchstart', 100);
      touch(form, 'touchmove', 260);
      touch(form, 'touchend', 260);
      await fixture.whenStable();
      expect(dialog.isOpen()).toBe(true);

      Object.defineProperty(form, 'scrollTop', { value: 0, configurable: true });
      touch(form, 'touchstart', 100);
      touch(form, 'touchmove', 260);
      touch(form, 'touchend', 260);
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

  describe('receipt', () => {
    const png = () => new File([new Uint8Array([1, 2, 3])], 'lunch.png', { type: 'image/png' });
    const drop = async (
      el: HTMLElement,
      file: File,
      fixture: { whenStable(): Promise<unknown> },
    ) => {
      const event = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { files: [file] } });
      el.dispatchEvent(event);
      await fixture.whenStable();
    };
    const flush = () => new Promise((resolve) => setTimeout(resolve));

    it('hides the drop zone when the bridge cannot store receipts', async () => {
      const { q, open } = await render();
      await open();
      expect(q('drop-zone')).toBeNull();
    });

    it('stores a dropped image and links it to the saved transaction', async () => {
      const saveReceipt = vi.fn().mockResolvedValue('receipts/abc.png');
      const { q, type, open, store, dialog, fixture } = await render(saveReceipt);
      await open();
      await drop(q('drop-zone')!, png(), fixture);
      expect(q('receipt-name')!.textContent).toContain('lunch.png');
      await type('amount', '5');
      q<HTMLButtonElement>('save')!.click();
      await flush();
      expect(saveReceipt).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]), 'image/png');
      expect(store.transactions()[0].receipt).toBe('receipts/abc.png');
      expect(dialog.isOpen()).toBe(false);
    });

    describe('on the phone', () => {
      const photo = () => new File([new Uint8Array([9])], 'receipt.jpg', { type: 'image/jpeg' });
      const withCamera = (capture: ReceiptCamera['capture']) =>
        render(vi.fn().mockResolvedValue('receipts/p.jpg'), { capture });

      it('offers the camera and the gallery instead of the file picker', async () => {
        const { q, open } = await withCamera(vi.fn());
        await open();
        expect(q('receipt-camera')).toBeTruthy();
        expect(q('receipt-gallery')).toBeTruthy();
        expect(q('receipt-input')).toBeNull();
      });

      it('attaches the photo and saves it through the receipt store', async () => {
        const capture = vi.fn().mockResolvedValue({ ok: true, file: photo() });
        const { q, type, open, store, fixture } = await withCamera(capture);
        await open();
        q<HTMLButtonElement>('receipt-camera')!.click();
        await fixture.whenStable();
        expect(capture).toHaveBeenCalledWith('camera');
        expect(q('receipt-name')!.textContent).toContain('receipt.jpg');
        await type('amount', '5');
        q<HTMLButtonElement>('save')!.click();
        await flush();
        expect(store.transactions()[0].receipt).toBe('receipts/p.jpg');
      });

      it('picks from the gallery', async () => {
        const capture = vi.fn().mockResolvedValue({ ok: true, file: photo() });
        const { q, open, fixture } = await withCamera(capture);
        await open();
        q<HTMLButtonElement>('receipt-gallery')!.click();
        await fixture.whenStable();
        expect(capture).toHaveBeenCalledWith('gallery');
        expect(q('receipt-name')).toBeTruthy();
      });

      describe('after Android killed the app while the camera was open', () => {
        it('reopens the form with the earlier input and prefills from the photo', async () => {
          localStorage.setItem(
            'kakeibo.expenseDraft',
            JSON.stringify({
              kind: 'expense',
              amount: '',
              categoryId: null,
              date: '',
              note: 'Lunch',
            }),
          );
          let restored!: (r: CaptureResult) => void;
          const camera: ReceiptCamera = {
            capture: vi.fn(),
            onRestored: (handler) => (restored = handler),
          };
          const ctx = await render(vi.fn(), camera, {
            read: vi.fn().mockResolvedValue(['REWE Markt', 'SUMME EUR 3,68']),
          });
          restored({ ok: true, file: photo() });
          await ctx.fixture.whenStable();
          await flush();
          await ctx.fixture.whenStable();
          expect(ctx.q('amount')).toBeTruthy();
          expect(ctx.q<HTMLInputElement>('amount')!.value).toBe('3,68');
          expect(ctx.q<HTMLInputElement>('note')!.value).toBe('Lunch');
          expect(ctx.q('receipt-name')).toBeTruthy();
          expect(localStorage.getItem('kakeibo.expenseDraft')).toBeNull();
        });
      });

      describe('suggestions from the receipt', () => {
        const lines = ['REWE Markt', 'SUMME EUR 3,68', '25.11.2026'];
        const scan = (read: ReceiptReader['read']) =>
          render(
            vi.fn().mockResolvedValue('receipts/p.jpg'),
            {
              capture: vi.fn().mockResolvedValue({ ok: true, file: photo() }),
            },
            { read },
          );
        const take = async (ctx: Awaited<ReturnType<typeof scan>>) => {
          await ctx.open();
          ctx.q<HTMLButtonElement>('receipt-camera')!.click();
          await ctx.fixture.whenStable();
          await flush();
          await ctx.fixture.whenStable();
        };

        it('prefills amount, date and note and marks them as suggestions', async () => {
          const ctx = await scan(vi.fn().mockResolvedValue(lines));
          await take(ctx);
          expect(ctx.q<HTMLInputElement>('amount')!.value).toBe('3,68');
          expect(ctx.q<HTMLInputElement>('note')!.value).toBe('REWE Markt');
          expect(ctx.fixture.componentInstance['date']()).toBe('2026-11-25');
          expect(ctx.q('amount-suggested')).toBeTruthy();
          expect(ctx.q('date-suggested')).toBeTruthy();
          expect(ctx.q('note-suggested')).toBeTruthy();
        });

        it('drops the label of a field once the user edits it', async () => {
          const ctx = await scan(vi.fn().mockResolvedValue(lines));
          await take(ctx);
          await ctx.type('amount', '4,00');
          expect(ctx.q('amount-suggested')).toBeNull();
          expect(ctx.q('note-suggested')).toBeTruthy();
        });

        it('keeps what the user already typed', async () => {
          const ctx = await scan(vi.fn().mockResolvedValue(lines));
          await ctx.open();
          await ctx.type('amount', '9');
          ctx.q<HTMLButtonElement>('receipt-camera')!.click();
          await ctx.fixture.whenStable();
          await flush();
          await ctx.fixture.whenStable();
          expect(ctx.q<HTMLInputElement>('amount')!.value).toBe('9');
          expect(ctx.q('amount-suggested')).toBeNull();
          expect(ctx.q<HTMLInputElement>('note')!.value).toBe('REWE Markt');
        });

        it.each([
          ['a failed recognition', null],
          ['an empty recognition', []],
          ['unreadable text', ['#%&', '1 2']],
        ])('leaves the form as it is after %s', async (_name, result) => {
          const ctx = await scan(vi.fn().mockResolvedValue(result));
          await take(ctx);
          expect(ctx.q<HTMLInputElement>('amount')!.value).toBe('');
          expect(ctx.q<HTMLInputElement>('note')!.value).toBe('');
          expect(ctx.q('amount-suggested')).toBeNull();
          expect(ctx.q('receipt-error')).toBeNull();
          expect(ctx.q('receipt-name')).toBeTruthy();
        });

        it('ignores a result that arrives after the dialog was reopened', async () => {
          let finish!: (value: string[]) => void;
          const ctx = await scan(() => new Promise((resolve) => (finish = resolve)));
          await ctx.open();
          ctx.q<HTMLButtonElement>('receipt-camera')!.click();
          await ctx.fixture.whenStable();
          ctx.dialog.hide();
          await ctx.fixture.whenStable();
          await ctx.open();
          finish(lines);
          await flush();
          await ctx.fixture.whenStable();
          expect(ctx.q<HTMLInputElement>('amount')!.value).toBe('');
        });
      });

      it('explains a denied camera permission', async () => {
        const capture = vi.fn().mockResolvedValue({ ok: false, reason: 'denied' });
        const { q, open, fixture } = await withCamera(capture);
        await open();
        q<HTMLButtonElement>('receipt-camera')!.click();
        await fixture.whenStable();
        expect(q('receipt-error')!.textContent).toContain('Camera access is denied');
        expect(q('receipt-name')).toBeNull();
      });

      it('explains a denied photo permission', async () => {
        const capture = vi.fn().mockResolvedValue({ ok: false, reason: 'denied' });
        const { q, open, fixture } = await withCamera(capture);
        await open();
        q<HTMLButtonElement>('receipt-gallery')!.click();
        await fixture.whenStable();
        expect(q('receipt-error')!.textContent).toContain('Photo access is denied');
      });

      it('stays quiet when the user cancels', async () => {
        const capture = vi.fn().mockResolvedValue({ ok: false, reason: 'cancelled' });
        const { q, open, fixture } = await withCamera(capture);
        await open();
        q<HTMLButtonElement>('receipt-camera')!.click();
        await fixture.whenStable();
        expect(q('receipt-error')).toBeNull();
      });

      it('shows an error when the photo cannot be loaded', async () => {
        const capture = vi.fn().mockResolvedValue({ ok: false, reason: 'failed' });
        const { q, open, fixture } = await withCamera(capture);
        await open();
        q<HTMLButtonElement>('receipt-gallery')!.click();
        await fixture.whenStable();
        expect(q('receipt-error')!.textContent).toContain('could not be loaded');
      });
    });

    it('saves without a receipt when none was dropped', async () => {
      const saveReceipt = vi.fn();
      const { q, type, open, store } = await render(saveReceipt);
      await open();
      await type('amount', '5');
      q<HTMLButtonElement>('save')!.click();
      await flush();
      expect(saveReceipt).not.toHaveBeenCalled();
      expect(store.transactions()[0].receipt).toBeUndefined();
    });

    it('rejects files that are not supported images or are too large', async () => {
      const { q, open, fixture } = await render(vi.fn());
      await open();
      await drop(q('drop-zone')!, new File(['x'], 'a.pdf', { type: 'application/pdf' }), fixture);
      expect(q('receipt-error')!.textContent).toContain('PNG');
      expect(q('receipt-name')).toBeNull();
      const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.png', {
        type: 'image/png',
      });
      await drop(q('drop-zone')!, big, fixture);
      expect(q('receipt-error')!.textContent).toContain('10 MB');
      expect(q('receipt-name')).toBeNull();
    });

    it('adds no transaction and stays open when storing the receipt fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { q, type, open, store, dialog, fixture } = await render(
        vi.fn().mockRejectedValue(new Error('disk full')),
      );
      await open();
      await drop(q('drop-zone')!, png(), fixture);
      await type('amount', '5');
      q<HTMLButtonElement>('save')!.click();
      await flush();
      await fixture.whenStable();
      expect(store.transactions()).toEqual([]);
      expect(dialog.isOpen()).toBe(true);
      expect(q('receipt-error')).toBeTruthy();
      expect(q<HTMLButtonElement>('save')!.disabled).toBe(false);
    });

    it('ignores Escape, ✕ and backdrop while the receipt is being saved', async () => {
      let finish!: (path: string) => void;
      const saveReceipt = vi.fn(() => new Promise<string>((resolve) => (finish = resolve)));
      const { q, type, open, store, dialog, fixture } = await render(saveReceipt);
      await open();
      await drop(q('drop-zone')!, png(), fixture);
      await type('amount', '5');
      q<HTMLButtonElement>('save')!.click();
      await flush();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      q<HTMLButtonElement>('close')!.click();
      q('backdrop')!.click();
      expect(dialog.isOpen()).toBe(true);
      finish('receipts/a.png');
      await flush();
      expect(store.transactions().length).toBe(1);
      expect(dialog.isOpen()).toBe(false);
    });

    it('removes an attached receipt', async () => {
      const { q, open, fixture } = await render(vi.fn());
      await open();
      await drop(q('drop-zone')!, png(), fixture);
      q<HTMLButtonElement>('receipt-remove')!.click();
      await fixture.whenStable();
      expect(q('receipt-name')).toBeNull();
    });
  });
});

describe('AddExpenseDialog in German', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 26, 12));
  });
  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(I18n).setLanguage('en');
  });

  it('shows a German heading and a German validation message', async () => {
    const { q, type, open, fixture } = await render();
    TestBed.inject(I18n).setLanguage('de');
    await open();
    expect(fixture.nativeElement.querySelector('#expense-title').textContent).toBe('Neue Ausgabe');
    await type('amount', 'abc');
    expect(q('amount-error')?.textContent).toContain('Gib einen Betrag über 0 ein');
  });

  it('saves income without a category, with no receipt zone and no XP', async () => {
    const { q, type, open, store, fixture } = await render(() => Promise.resolve('r'));
    await open();
    q<HTMLButtonElement>('kind-income')!.click();
    await fixture.whenStable();
    expect(q('drop-zone')).toBeNull();
    q<HTMLButtonElement>('chip-none')!.click();
    await type('amount', '120,50');
    const xp = store.game().xp;
    q<HTMLButtonElement>('save')!.click();
    await fixture.whenStable();
    expect(store.deposits()).toMatchObject([{ amountCents: 12050, date: '2026-11-26' }]);
    expect(store.deposits()[0].categoryId).toBeUndefined();
    expect(store.transactions()).toEqual([]);
    expect(store.game().xp).toBe(xp);
    expect(q('expense-dialog')).toBeNull();
  });

  it('saves income with a chosen category', async () => {
    const { q, root, type, open, store, fixture } = await render();
    await open();
    q<HTMLButtonElement>('kind-income')!.click();
    await fixture.whenStable();
    root.querySelectorAll<HTMLButtonElement>('[data-testid="chip"]')[1].click();
    await type('amount', '10');
    q<HTMLButtonElement>('save')!.click();
    await fixture.whenStable();
    expect(store.deposits()[0].categoryId).toBe(store.categories()[1].id);
  });

  describe('faster entry', () => {
    it('focuses the amount field when the dialog opens', async () => {
      const { q, open, fixture } = await render();
      document.body.appendChild(fixture.nativeElement);
      await open();
      await fixture.whenStable();
      expect(document.activeElement).toBe(q('amount'));
      expect(q('amount')!.getAttribute('inputmode')).toBe('decimal');
      fixture.nativeElement.remove();
    });

    it('offers no repeat shortcut or frequent chips before any expense', async () => {
      const { q, open } = await render();
      await open();
      expect(q('repeat-last')).toBeNull();
      expect(q('frequent-chip')).toBeNull();
    });

    it('repeats the last expense and saves it in one more tap', async () => {
      const { q, open, store, type, fixture } = await render();
      const cat = store.categories()[2].id;
      store.addTransaction({
        amountCents: 1250,
        categoryId: cat,
        date: '2026-11-20',
        note: 'Lunch',
      });
      await open();
      q<HTMLButtonElement>('repeat-last')!.click();
      await fixture.whenStable();
      expect(q<HTMLInputElement>('amount')!.value).toBe('12,50');
      expect(q<HTMLInputElement>('note')!.value).toBe('Lunch');
      q<HTMLButtonElement>('save')!.click();
      await fixture.whenStable();
      const added = store.transactions().at(-1)!;
      expect([added.amountCents, added.categoryId, added.date]).toEqual([1250, cat, '2026-11-26']);
      void type;
    });

    it('shows the last used category first in the frequent chips', async () => {
      const { q, root, open, store, fixture } = await render();
      const [a, b] = [store.categories()[1], store.categories()[3]];
      for (const c of [a, a, b]) {
        store.addTransaction({ amountCents: 100, categoryId: c.id, date: '2026-11-20', note: '' });
      }
      await open();
      const chips = [...root.querySelectorAll<HTMLButtonElement>('[data-testid=frequent-chip]')];
      expect(chips.map((c) => c.textContent!.trim())).toEqual([b.name, a.name]);
      chips[0].click();
      await fixture.whenStable();
      expect(chips[0].getAttribute('aria-pressed')).toBe('true');
    });

    it('preselects the category of the last expense', async () => {
      const { q, open, store } = await render();
      const cat = store.categories()[3];
      store.addTransaction({ amountCents: 100, categoryId: cat.id, date: '2026-11-20', note: '' });
      await open();
      const chosen = q('expense-dialog')!.querySelector(
        '[data-testid=frequent-chip][aria-pressed=true]',
      );
      expect(chosen?.textContent?.trim()).toBe(cat.name);
    });

    it('shows every category exactly once, even with frequent chips', async () => {
      const { root, open, store } = await render();
      const used = store.categories()[1];
      store.addTransaction({ amountCents: 100, categoryId: used.id, date: '2026-11-20', note: '' });
      await open();
      const shown = [
        ...root.querySelectorAll('[data-testid=frequent-chip], [data-testid=chip]'),
      ].map((c) => c.textContent!.trim());
      expect(shown.length).toBe(store.categories().length);
      expect(new Set(shown).size).toBe(shown.length);
    });

    it('sets yesterday and back to today', async () => {
      const { q, open, fixture } = await render();
      await open();
      q<HTMLButtonElement>('date-yesterday')!.click();
      await fixture.whenStable();
      expect(
        fixture.debugElement.query(By.css('[data-testid=date]')).componentInstance.value(),
      ).toBe('2026-11-25');
      q<HTMLButtonElement>('date-today')!.click();
      await fixture.whenStable();
      expect(
        fixture.debugElement.query(By.css('[data-testid=date]')).componentInstance.value(),
      ).toBe('2026-11-26');
    });
  });
});

import { formatEuros } from '../budgets/parse-euros';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { RECEIPT_TYPES, STORAGE } from '../data/storage';
import { Store } from '../data/store';
import { HeaderEvents } from '../header-events';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { DatePicker } from '../ui/date-picker';
import { Dialog } from '../ui/dialog';
import { FilePicker } from '../ui/file-picker';
import { successHaptic } from '../ui/haptics';
import { playSound } from '../ui/sounds';
import { GameEvents } from '../mascot/game-events';
import { CaptureResult, ReceiptSource } from '../platform/capacitor-camera';
import { parseAmount } from './amount';
import { isoDateOf } from './iso-date';
import { parseReceipt } from './receipt-parse';
import { ExpenseDialog } from './expense-dialog';
import { Button } from '../ui/button';
import { Field } from '../ui/field';

export { isoDateOf };

/** Keep the size limit in sync with `MAX_RECEIPT_BYTES` in `electron/storage.js`. */
const RECEIPT_ACCEPT = RECEIPT_TYPES.join(',');
/** Keep in sync with `maxlength` of the note input in the template. */
const NOTE_MAX_LENGTH = 120;
const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
/** The form as it was when the camera opened; Android may kill the app meanwhile. */
const FREQUENT_COUNT = 4;
/** With fewer categories the full list is short enough; a second row would only repeat it. */
const FREQUENT_MIN_CATEGORIES = 4;
const DRAFT_KEY = 'kakeibo.expenseDraft';

interface Draft {
  kind: 'expense' | 'income';
  amount: string;
  categoryId: string | null;
  date: string;
  note: string;
}

@Component({
  selector: 'app-add-expense-dialog',
  imports: [Field, FilePicker, Button, DatePicker, Dialog, TPipe],
  styleUrl: './add-expense-dialog.css',
  templateUrl: './add-expense-dialog.html',
})
export class AddExpenseDialog {
  protected readonly dialog = inject(ExpenseDialog);
  protected readonly store = inject(Store);
  private readonly storage = inject(STORAGE);
  private readonly headerEvents = inject(HeaderEvents);
  private readonly gameEvents = inject(GameEvents);
  private readonly i18n = inject(I18n);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly receiptAccept = RECEIPT_ACCEPT;
  protected readonly canAttachReceipt = !!this.storage.saveReceipt;
  /** Set on the phone app, which offers the camera and gallery instead of a file picker. */
  protected readonly camera = this.storage.camera;
  protected readonly receipt = signal<File | null>(null);
  protected readonly capturing = signal(false);
  protected readonly receiptError = signal<string | null>(null);
  protected readonly dragging = signal(false);
  protected readonly saving = signal(false);
  /** Values read from the receipt photo. A label shows while the field still holds its value. */
  protected readonly suggested = signal<{ amount?: string; date?: string; note?: string }>({});
  protected readonly amountSuggested = computed(
    () => this.suggested().amount !== undefined && this.amount() === this.suggested().amount,
  );
  protected readonly dateSuggested = computed(
    () => this.suggested().date !== undefined && this.date() === this.suggested().date,
  );
  protected readonly noteSuggested = computed(
    () => this.suggested().note !== undefined && this.note() === this.suggested().note,
  );
  /** The date the form opened with; a different date means the user chose one. */
  protected openedDate = '';
  /** Bumped on every opening and capture, so a slow recognition cannot fill a newer form. */
  private recognitionRun = 0;
  /** A form saved before the app was killed; the next opening uses it instead of a blank form. */
  private restoredDraft: Draft | null = null;
  /** The photo that arrived with the restart; the opening effect applies it after the reset. */
  private restoredCapture: CaptureResult | null = null;

  protected readonly kind = signal<'expense' | 'income'>('expense');
  protected readonly amount = signal('');
  protected readonly categoryId = signal<string | null>(null);
  protected readonly date = signal('');
  protected readonly note = signal('');

  protected readonly amountCents = computed(() => parseAmount(this.amount()));
  /** Shown only once the user typed something, so a fresh dialog does not open with an error. */
  protected readonly amountInvalid = computed(
    () => this.amount().trim() !== '' && this.amountCents() === null,
  );
  protected readonly canSave = computed(
    () =>
      this.amountCents() !== null &&
      (this.kind() === 'income' || this.categoryId() !== null) &&
      this.date() !== '' &&
      !this.saving(),
  );

  /** The newest transaction, for the "same as last" shortcut. */
  protected readonly lastTransaction = computed(() => this.store.transactions().at(-1) ?? null);
  /** Categories to offer as one-tap chips: the last used first, then the most used. */
  protected readonly frequentCategories = computed(() => {
    const categories = this.store.categories();
    if (categories.length <= FREQUENT_MIN_CATEGORIES) return [];
    const counts = new Map<string, number>();
    for (const t of this.store.transactions()) {
      counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
    }
    const last = this.lastTransaction()?.categoryId;
    const ranked = categories
      .filter((c) => counts.has(c.id))
      .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
    const lastCategory = ranked.find((c) => c.id === last);
    const ordered = lastCategory
      ? [lastCategory, ...ranked.filter((c) => c !== lastCategory)]
      : ranked;
    return ordered.slice(0, FREQUENT_COUNT);
  });
  /** The full list without the frequent chips, so no category is shown twice. */
  protected readonly otherCategories = computed(() => {
    const frequent = new Set(this.frequentCategories().map((c) => c.id));
    return this.store.categories().filter((c) => !frequent.has(c.id));
  });
  protected readonly yesterday = computed(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return isoDateOf(d);
  });

  /** Fills the form with the amount, category and note of the newest expense. */
  protected repeatLast(): void {
    const last = this.lastTransaction();
    if (!last || !this.store.categories().some((c) => c.id === last.categoryId)) return;
    this.kind.set('expense');
    this.amount.set(formatEuros(last.amountCents, 'always'));
    this.categoryId.set(last.categoryId);
    this.note.set(last.note.slice(0, NOTE_MAX_LENGTH));
  }

  /** Switching back to an expense needs a category again; income may have none. */
  protected setKind(kind: 'expense' | 'income'): void {
    this.kind.set(kind);
    if (kind === 'expense' && this.categoryId() === null) {
      this.categoryId.set(this.store.categories()[0]?.id ?? null);
    }
  }

  constructor() {
    // Each click on the header's add button bumps the counter; zero means no click yet.
    effect(() => {
      if (this.headerEvents.addExpenseRequested() > 0) untracked(() => this.dialog.show());
    });
    // Every opening starts from a blank form with today's date and the first category.
    effect(() => {
      if (!this.dialog.isOpen()) return;
      untracked(() => {
        const draft = this.restoredDraft;
        this.restoredDraft = null;
        this.kind.set(draft?.kind ?? 'expense');
        this.amount.set(draft?.amount ?? '');
        this.note.set(draft?.note ?? '');
        this.openedDate = isoDateOf(new Date());
        this.date.set(draft?.date || this.openedDate);
        this.suggested.set({});
        this.recognitionRun++;
        this.receipt.set(null);
        this.receiptError.set(null);
        this.dragging.set(false);
        this.capturing.set(false);
        this.saving.set(false);
        const draftCategory = this.store.categories().find((c) => c.id === draft?.categoryId);
        const lastId = this.lastTransaction()?.categoryId;
        const lastCategory = this.store.categories().find((c) => c.id === lastId);
        this.categoryId.set(
          draftCategory?.id ?? lastCategory?.id ?? this.store.categories()[0]?.id ?? null,
        );
        const capture = this.restoredCapture;
        this.restoredCapture = null;
        if (capture) void this.finishCapture(capture, 'camera');
        // The number pad opens right away, so the amount is the first thing the user types.
        afterNextRender(
          () =>
            this.host.nativeElement
              .querySelector<HTMLInputElement>('[data-testid=amount]')
              ?.focus(),
          { injector: this.injector },
        );
      });
    });
    this.camera?.onRestored?.((result) => this.resumeAfterRestart(result));
  }

  private saveDraft(): void {
    const draft: Draft = {
      kind: this.kind(),
      amount: this.amount(),
      categoryId: this.categoryId(),
      date: this.date(),
      note: this.note(),
    };
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Without the draft the form opens blank after a restart; the photo still attaches.
    }
  }

  private clearDraft(): void {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Nothing to clear.
    }
  }

  private takeDraft(): Draft | null {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      localStorage.removeItem(DRAFT_KEY);
      return raw ? (JSON.parse(raw) as Draft) : null;
    } catch {
      return null;
    }
  }

  /** The app was killed while the camera was open: reopen the form and use the photo. */
  private resumeAfterRestart(result: CaptureResult): void {
    const draft = this.takeDraft();
    if (this.dialog.isOpen()) {
      void this.finishCapture(result, 'camera');
      return;
    }
    this.restoredDraft = draft;
    this.restoredCapture = result;
    this.dialog.show();
  }

  /** Closes without saving. Ignored while a save runs, so a cancel cannot race the write. */
  protected close(): void {
    if (!this.saving()) this.dialog.hide();
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    this.attach(event.dataTransfer?.files[0]);
  }

  protected onFilePicked(files: File[]): void {
    this.attach(files[0]);
  }

  protected removeReceipt(): void {
    this.receipt.set(null);
    this.receiptError.set(null);
    this.recognitionRun++;
  }

  /** Takes a photo or picks one from the gallery; the user sees an error if the access is denied. */
  protected async capture(source: ReceiptSource): Promise<void> {
    if (!this.camera || this.capturing()) return;
    this.capturing.set(true);
    this.receiptError.set(null);
    this.saveDraft();
    try {
      await this.finishCapture(await this.camera.capture(source), source);
    } finally {
      this.capturing.set(false);
      this.clearDraft();
    }
  }

  private async finishCapture(result: CaptureResult, source: ReceiptSource): Promise<void> {
    this.receiptError.set(null);
    if (result.ok) {
      this.attach(result.file);
      if (this.receipt() === result.file) void this.suggestFrom(result.file);
    } else if (result.reason === 'denied') {
      this.receiptError.set(
        this.i18n.t(
          source === 'camera' ? 'expense.errorCameraDenied' : 'expense.errorGalleryDenied',
        ),
      );
    } else if (result.reason === 'failed') {
      this.receiptError.set(this.i18n.t('expense.errorCapture'));
    }
  }

  /**
   * Reads the photo on the device and fills the fields the user has not touched. Any failure or
   * empty result leaves the form as it is.
   */
  private async suggestFrom(file: File): Promise<void> {
    const reader = this.storage.receiptReader;
    if (!reader) return;
    const run = ++this.recognitionRun;
    const lines = await reader.read(file);
    if (!lines || run !== this.recognitionRun || this.kind() !== 'expense') return;
    const found = parseReceipt(lines);
    const next: { amount?: string; date?: string; note?: string } = {};
    if (found.amountCents !== undefined && this.amount() === '') {
      next.amount = formatEuros(found.amountCents, 'always');
      this.amount.set(next.amount);
    }
    if (
      found.date !== undefined &&
      found.date !== this.openedDate &&
      this.date() === this.openedDate
    ) {
      next.date = found.date;
      this.date.set(found.date);
    }
    if (found.payee !== undefined && this.note() === '') {
      next.note = found.payee.slice(0, NOTE_MAX_LENGTH);
      this.note.set(next.note);
    }
    this.suggested.update((previous) => ({ ...previous, ...next }));
  }

  private attach(file: File | undefined): void {
    if (!file) return;
    if (!RECEIPT_TYPES.includes(file.type)) {
      this.receiptError.set(this.i18n.t('expense.errorType'));
    } else if (file.size > RECEIPT_MAX_BYTES) {
      this.receiptError.set(this.i18n.t('expense.errorSize'));
    } else {
      this.receipt.set(file);
      this.receiptError.set(null);
    }
  }

  /** Stores the receipt first and adds the transaction only if that worked. */
  protected async save(): Promise<void> {
    const amountCents = this.amountCents();
    const categoryId = this.categoryId();
    if (!this.canSave() || amountCents === null) return;
    if (this.kind() === 'income') {
      const id = this.store.addIncome({
        amountCents,
        categoryId,
        date: this.date(),
        note: this.note(),
      });
      if (id) {
        successHaptic();
        playSound('saved');
        this.gameEvents.emit('expense-added', this.i18n.t('expense.savedIncome'));
        this.dialog.hide();
      }
      return;
    }
    if (categoryId === null) return;
    this.saving.set(true);
    try {
      const file = this.receipt();
      let receipt: string | undefined;
      if (file && this.storage.saveReceipt) {
        receipt = await this.storage.saveReceipt(
          new Uint8Array(await file.arrayBuffer()),
          file.type,
        );
      }
      const xpBefore = this.store.game().xp;
      const id = this.store.addTransaction({
        amountCents,
        categoryId,
        date: this.date(),
        note: this.note(),
        receipt,
      });
      if (id) {
        successHaptic();
        playSound('saved');
        this.gameEvents.emit('expense-added', undefined, {
          xp: this.store.game().xp - xpBefore,
          categoryId,
        });
        this.dialog.hide();
      }
    } catch (err) {
      console.error('Saving the receipt failed', err);
      this.receiptError.set(this.i18n.t('expense.errorSave'));
    } finally {
      this.saving.set(false);
    }
  }
}

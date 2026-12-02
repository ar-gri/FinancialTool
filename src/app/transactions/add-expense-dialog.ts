import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RECEIPT_TYPES, STORAGE } from '../data/storage';
import { Store } from '../data/store';
import { HeaderEvents } from '../header-events';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { DatePicker } from '../ui/date-picker';
import { successHaptic } from '../ui/haptics';
import { GameEvents } from '../mascot/game-events';
import { ReceiptSource } from '../platform/capacitor-camera';
import { parseAmount } from './amount';
import { ExpenseDialog } from './expense-dialog';

/** `YYYY-MM-DD` of the local calendar day, the format of `<input type="date">`. */
export function isoDateOf(day: Date): string {
  const month = String(day.getMonth() + 1).padStart(2, '0');
  const date = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${month}-${date}`;
}

/** Keep the size limit in sync with `MAX_RECEIPT_BYTES` in `electron/storage.js`. */
const RECEIPT_ACCEPT = RECEIPT_TYPES.join(',');
const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

@Component({
  selector: 'app-add-expense-dialog',
  imports: [DatePicker, TPipe],
  host: { '(document:keydown.escape)': 'close()' },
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

  protected readonly receiptAccept = RECEIPT_ACCEPT;
  protected readonly canAttachReceipt = !!this.storage.saveReceipt;
  /** Set on the phone app, which offers the camera and gallery instead of a file picker. */
  protected readonly camera = this.storage.camera;
  protected readonly receipt = signal<File | null>(null);
  protected readonly capturing = signal(false);
  protected readonly receiptError = signal<string | null>(null);
  protected readonly dragging = signal(false);
  protected readonly saving = signal(false);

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
        this.kind.set('expense');
        this.amount.set('');
        this.note.set('');
        this.date.set(isoDateOf(new Date()));
        this.receipt.set(null);
        this.receiptError.set(null);
        this.dragging.set(false);
        this.capturing.set(false);
        this.saving.set(false);
        this.categoryId.set(this.store.categories()[0]?.id ?? null);
      });
    });
  }

  /** Closes without saving. Ignored while a save runs, so a cancel cannot race the write. */
  protected close(): void {
    if (!this.saving()) this.dialog.hide();
  }

  /** The backdrop only counts when the click hit it and not the panel. */
  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.close();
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

  protected onFilePicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.attach(input.files?.[0]);
    input.value = '';
  }

  protected removeReceipt(): void {
    this.receipt.set(null);
    this.receiptError.set(null);
  }

  /** Takes a photo or picks one from the gallery; the user sees an error if the access is denied. */
  protected async capture(source: ReceiptSource): Promise<void> {
    if (!this.camera || this.capturing()) return;
    this.capturing.set(true);
    this.receiptError.set(null);
    try {
      const result = await this.camera.capture(source);
      if (result.ok) this.attach(result.file);
      else if (result.reason === 'denied') {
        this.receiptError.set(
          this.i18n.t(
            source === 'camera' ? 'expense.errorCameraDenied' : 'expense.errorGalleryDenied',
          ),
        );
      } else if (result.reason === 'failed') {
        this.receiptError.set(this.i18n.t('expense.errorCapture'));
      }
    } finally {
      this.capturing.set(false);
    }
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
      const id = this.store.addTransaction({
        amountCents,
        categoryId,
        date: this.date(),
        note: this.note(),
        receipt,
      });
      if (id) {
        successHaptic();
        this.gameEvents.emit('expense-added');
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

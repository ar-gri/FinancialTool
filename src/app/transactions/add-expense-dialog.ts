import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Store } from '../data/store';
import { parseAmount } from './amount';
import { ExpenseDialog } from './expense-dialog';

/** `YYYY-MM-DD` of the local calendar day, the format of `<input type="date">`. */
export function isoDateOf(day: Date): string {
  const month = String(day.getMonth() + 1).padStart(2, '0');
  const date = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${month}-${date}`;
}

@Component({
  selector: 'app-add-expense-dialog',
  host: { '(document:keydown.escape)': 'dialog.hide()' },
  styleUrl: './add-expense-dialog.css',
  templateUrl: './add-expense-dialog.html',
})
export class AddExpenseDialog {
  protected readonly dialog = inject(ExpenseDialog);
  protected readonly store = inject(Store);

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
    () => this.amountCents() !== null && this.categoryId() !== null && this.date() !== '',
  );

  constructor() {
    // Every opening starts from a blank form with today's date and the first category.
    effect(() => {
      if (!this.dialog.isOpen()) return;
      untracked(() => {
        this.amount.set('');
        this.note.set('');
        this.date.set(isoDateOf(new Date()));
        this.categoryId.set(this.store.categories()[0]?.id ?? null);
      });
    });
  }

  /** Closes without saving; the backdrop only counts when the click hit it and not the panel. */
  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.dialog.hide();
  }

  protected save(): void {
    const amountCents = this.amountCents();
    const categoryId = this.categoryId();
    if (!this.canSave() || amountCents === null || categoryId === null) return;
    const id = this.store.addTransaction({
      amountCents,
      categoryId,
      date: this.date(),
      note: this.note(),
    });
    if (id) this.dialog.hide();
  }
}

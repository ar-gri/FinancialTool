import { Component, computed, inject, signal } from '@angular/core';
import { MoneyPipe } from '../data/money.pipe';
import { TPipe } from '../i18n/t.pipe';
import { budgetStatus, categorySpend, pocketMoneyTotal, totalBudget } from '../data/selectors';
import { Store } from '../data/store';
import { parseEuros } from './parse-euros';
import { EmptyState } from '../ui/empty-state';
import { Icon } from '../ui/icon';

@Component({
  selector: 'app-budgets-view',
  imports: [Icon, EmptyState, MoneyPipe, TPipe],
  styleUrl: './budgets-view.css',
  templateUrl: './budgets-view.html',
})
export class BudgetsView {
  private readonly store = inject(Store);

  protected readonly month = this.store.selectedMonth;
  protected readonly cards = computed(() =>
    categorySpend(this.store.categories(), this.store.transactions(), this.month()).map((c) => ({
      ...c,
      /** The base limit the user edits; the rolled-over amount is shown on top of it. */
      limitCents: c.category.monthlyLimitCents,
      status: budgetStatus(c.spentCents, c.limitCents),
      /** Bar fill in percent, capped at 100. */
      fill: c.usedRatio === null ? 0 : Math.min(100, Math.floor(c.usedRatio * 100)),
    })),
  );
  protected readonly total = computed(() => totalBudget(this.store.categories()));

  /** Id of the category whose limit is being edited. */
  protected readonly editingId = signal<string | null>(null);
  protected readonly invalid = signal(false);

  protected startEdit(id: string): void {
    this.invalid.set(false);
    this.editingId.set(id);
  }

  protected editValue(cents: number | null): string {
    if (cents === null) return '';
    return (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2).replace('.', ',');
  }

  /** Saves the typed limit; an empty field removes the limit. Invalid input keeps the editor open on Enter and discards the edit on blur. */
  protected commit(id: string, text: string, leaving = false): void {
    if (this.editingId() !== id) return;
    const trimmed = text.trim();
    const cents = trimmed === '' ? null : parseEuros(trimmed);
    if ((trimmed !== '' && cents === null) || !this.store.setCategoryLimit(id, cents)) {
      if (leaving) this.cancel();
      else this.invalid.set(true);
      return;
    }
    this.cancel();
  }

  protected setRollover(id: string, on: boolean): void {
    this.store.setCategoryRollover(id, on);
  }

  protected readonly pocketEntries = this.store.pocketMoney;
  protected readonly pocketTotal = computed(() => pocketMoneyTotal(this.store.pocketMoney()));
  /** Id of the pocket money entry whose amount is being edited. */
  protected readonly editingPocketId = signal<string | null>(null);
  protected readonly pocketAmountInvalid = signal(false);
  protected readonly pocketAddInvalid = signal(false);

  /** Adds the typed person and amount; the form is cleared only when the entry was added. */
  protected addPocket(name: HTMLInputElement, amount: HTMLInputElement): void {
    const cents = parseEuros(amount.value.trim());
    if (cents === null || this.store.addPocketMoney(name.value, cents) === null) {
      this.pocketAddInvalid.set(true);
      return;
    }
    this.pocketAddInvalid.set(false);
    name.value = '';
    amount.value = '';
    name.focus();
  }

  protected startPocketEdit(id: string): void {
    this.pocketAmountInvalid.set(false);
    this.editingPocketId.set(id);
  }

  /** Saves the typed amount. Invalid input keeps the editor open on Enter and discards the edit on blur. */
  protected commitPocket(id: string, text: string, leaving = false): void {
    if (this.editingPocketId() !== id) return;
    const cents = parseEuros(text.trim());
    if (cents === null || !this.store.setPocketMoneyAmount(id, cents)) {
      if (leaving) this.cancelPocketEdit();
      else this.pocketAmountInvalid.set(true);
      return;
    }
    this.cancelPocketEdit();
  }

  protected cancelPocketEdit(): void {
    this.pocketAmountInvalid.set(false);
    this.editingPocketId.set(null);
  }

  protected removePocket(id: string): void {
    this.store.removePocketMoney(id);
  }

  protected cancel(): void {
    this.invalid.set(false);
    this.editingId.set(null);
  }
}

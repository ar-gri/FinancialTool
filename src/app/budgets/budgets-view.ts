import { Component, computed, inject, signal } from '@angular/core';
import { MoneyPipe } from '../data/money.pipe';
import { TPipe } from '../i18n/t.pipe';
import { budgetStatus, categorySpend, totalBudget } from '../data/selectors';
import { Store } from '../data/store';
import { monthKeyOf } from '../data/month';
import { parseEuros } from './parse-euros';
import { EmptyState } from '../ui/empty-state';

@Component({
  selector: 'app-budgets-view',
  imports: [EmptyState, MoneyPipe, TPipe],
  styleUrl: './budgets-view.css',
  templateUrl: './budgets-view.html',
})
export class BudgetsView {
  private readonly store = inject(Store);

  protected readonly month = monthKeyOf(new Date());
  protected readonly cards = computed(() =>
    categorySpend(this.store.categories(), this.store.transactions(), this.month).map((c) => ({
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

  protected cancel(): void {
    this.invalid.set(false);
    this.editingId.set(null);
  }
}

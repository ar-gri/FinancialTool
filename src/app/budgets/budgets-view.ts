import { Component, computed, inject, signal } from '@angular/core';
import { OrphanKeywordsDialog } from '../categories/orphan-keywords-dialog';
import { BudgetOptionsDialog } from './budget-options-dialog';
import { MoneyPipe } from '../data/money.pipe';
import { TPipe } from '../i18n/t.pipe';
import {
  categorySpend,
  isVariableCategory,
  limitInMonth,
  pocketMoneyTotal,
  sortBySpent,
  spendStatus,
  totalBudget,
} from '../data/selectors';
import { Store } from '../data/store';
import { parseEuros } from './parse-euros';
import { EmptyState } from '../ui/empty-state';
import { Field } from '../ui/field';
import { Icon } from '../ui/icon';
import { Skeleton } from '../ui/skeleton';
import { Button } from '../ui/button';
import { Card } from '../ui/card';

import { ProgressBar } from '../ui/progress-bar';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';
import { Tag } from '../ui/tag';
import { PageHeader } from '../ui/page-header';

@Component({
  selector: 'app-budgets-view',
  imports: [
    PageHeader,
    Card,
    Button,
    Skeleton,
    BudgetOptionsDialog,
    Icon,
    EmptyState,
    Field,
    MoneyPipe,
    OrphanKeywordsDialog,
    ProgressBar,
    Tag,
    TPipe,
    List,
    ListRow,
  ],
  styleUrl: './budgets-view.css',
  templateUrl: './budgets-view.html',
})
export class BudgetsView {
  private readonly store = inject(Store);
  protected readonly loading = this.store.loading;

  protected readonly month = this.store.selectedMonth;
  protected readonly cards = computed(() =>
    sortBySpent(
      categorySpend(this.store.categories(), this.store.transactions(), this.month()),
    ).map((c) => ({
      ...c,
      /** The base limit of the month; the rolled-over amount is shown on top of it. */
      limitCents: limitInMonth(c.category, this.month()),
      status: spendStatus(c),
      /** Fixed or variable cost, read the same way as in the options dialog. */
      variable: isVariableCategory(c.category),
      /** Bar fill in percent, capped at 100. */
      fill: c.usedRatio === null ? 0 : Math.min(100, Math.floor(c.usedRatio * 100)),
    })),
  );
  protected readonly total = computed(() => totalBudget(this.store.categories(), this.month()));

  /** Id of the category whose options dialog is open. */
  protected readonly optionsId = signal<string | null>(null);
  /** True while the dialog is open to create a new category. */
  protected readonly creating = signal(false);
  private opener: HTMLElement | null = null;

  protected readonly orphanCount = computed(() => this.store.orphanKeywords().length);
  protected readonly orphanDialogOpen = signal(false);

  protected startNew(opener?: HTMLElement | null): void {
    this.opener = opener ?? null;
    this.creating.set(true);
  }

  protected openOptions(id: string, opener?: HTMLElement | null): void {
    this.opener = opener ?? null;
    this.optionsId.set(id);
  }

  /** Closes the dialog and returns focus to the card that opened it. */
  protected closeOptions(): void {
    this.optionsId.set(null);
    this.creating.set(false);
    this.opener?.focus();
    this.opener = null;
  }

  protected editValue(cents: number | null): string {
    if (cents === null) return '';
    return (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2).replace('.', ',');
  }

  protected readonly pocketEntries = this.store.pocketMoney;
  protected readonly pocketTotal = computed(() => pocketMoneyTotal(this.store.pocketMoney()));
  /** Id of the pocket money entry whose amount is being edited. */
  protected readonly editingPocketId = signal<string | null>(null);
  protected readonly pocketAmountInvalid = signal(false);
  protected readonly pocketAddInvalid = signal(false);

  /** Adds the typed person and amount; the form is cleared only when the entry was added. */
  protected addPocket(name: Field, amount: Field): void {
    const cents = parseEuros(amount.nativeElement.value.trim());
    if (cents === null || this.store.addPocketMoney(name.nativeElement.value, cents) === null) {
      this.pocketAddInvalid.set(true);
      return;
    }
    this.pocketAddInvalid.set(false);
    name.reset();
    amount.reset();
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
}

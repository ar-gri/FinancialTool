import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { monthKeyOf } from '../categories/category-options';
import { MoneyPipe } from '../data/money.pipe';
import {
  budgetWarning,
  categorySpend,
  monthOf,
  monthTotal,
  recentTransactions,
} from '../data/selectors';
import { Store } from '../data/store';

@Component({
  selector: 'app-overview-view',
  imports: [DatePipe, MoneyPipe],
  styleUrl: './overview-view.css',
  templateUrl: './overview-view.html',
})
export class OverviewView {
  private readonly store = inject(Store);

  /** The month shown: the current calendar month. */
  protected readonly month = monthKeyOf(new Date());
  protected readonly spends = computed(() =>
    categorySpend(this.store.categories(), this.store.transactions(), this.month),
  );

  protected readonly spentCents = computed(() => monthTotal(this.store.transactions(), this.month));
  protected readonly budgetCents = computed(() => this.store.settings().monthlyBudgetCents);
  /** Negative when the month is over budget. */
  protected readonly remainingCents = computed(() => this.budgetCents() - this.spentCents());
  /** Bar fill in percent, capped at 100; 0 without a budget. */
  protected readonly budgetFill = computed(() =>
    this.budgetCents() > 0 ? Math.min(100, (this.spentCents() / this.budgetCents()) * 100) : 0,
  );

  protected readonly hasTransactions = computed(() =>
    this.store.transactions().some((t) => monthOf(t.date) === this.month),
  );

  /** Donut segments in category order; categories without spend are left out. */
  protected readonly segments = computed(() => {
    const total = this.spentCents();
    let offset = 0;
    return this.spends()
      .filter((s) => s.spentCents > 0)
      .map((s) => {
        const share = (s.spentCents / total) * 100;
        const segment = { id: s.category.id, color: s.category.color, share, offset };
        offset += share;
        return segment;
      });
  });

  protected readonly rows = computed(() =>
    this.spends().map((s) => ({
      ...s,
      percent: s.usedRatio === null ? null : Math.round(s.usedRatio * 100),
      over: (s.usedRatio ?? 0) > 1,
    })),
  );

  /** The five newest transactions of the month, with their category resolved; the note is the display name. */
  protected readonly recent = computed(() => {
    const categories = new Map(this.store.categories().map((c) => [c.id, c]));
    return recentTransactions(
      this.store.transactions().filter((t) => monthOf(t.date) === this.month),
      5,
    ).flatMap((t) => {
      const category = categories.get(t.categoryId);
      return category
        ? [
            {
              id: t.id,
              name: t.note || category.name,
              category,
              date: t.date,
              amountCents: t.amountCents,
            },
          ]
        : [];
    });
  });

  protected readonly warning = computed(() => {
    const worst = budgetWarning(this.spends());
    if (!worst) return null;
    const ratio = worst.usedRatio ?? 0;
    const percent = Math.round(ratio * 100);
    const over = ratio > 1;
    return {
      name: worst.category.name,
      over,
      text: over
        ? `${worst.category.name} is over its limit (${percent}%)`
        : `${worst.category.name} is at ${percent}% of its limit`,
    };
  });
}

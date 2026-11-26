import { Component, computed, inject } from '@angular/core';
import { monthKeyOf } from '../categories/category-options';
import { MoneyPipe } from '../data/money.pipe';
import { budgetWarning, categorySpend, monthTotal } from '../data/selectors';
import { Store } from '../data/store';

@Component({
  selector: 'app-overview-view',
  imports: [MoneyPipe],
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

  protected readonly warning = computed(() => {
    const worst = budgetWarning(this.spends());
    if (!worst) return null;
    const percent = Math.round((worst.usedRatio ?? 0) * 100);
    return {
      name: worst.category.name,
      over: percent >= 100,
      text:
        percent > 100
          ? `${worst.category.name} is over its limit (${percent}%)`
          : `${worst.category.name} is at ${percent}% of its limit`,
    };
  });
}

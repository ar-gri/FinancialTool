import { Component, computed, inject, signal } from '@angular/core';
import { MoneyPipe } from '../data/money.pipe';
import { monthlyAverage, totalBudget, yearMonthTotals } from '../data/selectors';
import { Store } from '../data/store';

@Component({
  selector: 'app-annual-view',
  imports: [MoneyPipe],
  styleUrl: './annual-view.css',
  templateUrl: './annual-view.html',
})
export class AnnualView {
  private readonly store = inject(Store);
  private readonly today = new Date();

  protected readonly year = signal(this.today.getFullYear());

  protected readonly monthTotals = computed(() =>
    yearMonthTotals(this.store.transactions(), this.year()),
  );
  protected readonly totalCents = computed(() => this.monthTotals().reduce((a, b) => a + b, 0));
  protected readonly averageCents = computed(() =>
    monthlyAverage(
      this.totalCents(),
      this.year(),
      this.today.getFullYear(),
      this.today.getMonth() + 1,
    ),
  );
  /** Monthly budget: the sum of all category limits. */
  protected readonly budgetCents = computed(() => totalBudget(this.store.categories()));

  protected changeYear(delta: number): void {
    this.year.update((y) => y + delta);
  }
}

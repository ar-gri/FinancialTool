import { Component, computed, inject } from '@angular/core';
import { MoneyPipe } from '../data/money.pipe';
import { monthTotal, totalBudget } from '../data/selectors';
import { Store } from '../data/store';
import { monthKeyOf } from '../categories/category-options';

@Component({
  selector: 'app-overview-view',
  imports: [MoneyPipe],
  styleUrl: './overview-view.css',
  template: `
    <section class="card" data-testid="monthly-budget">
      <span class="label">MONTHLY BUDGET</span>
      <b class="amount" data-testid="monthly-budget-total">{{ budget() | money }}</b>
      <span class="hint" data-testid="monthly-budget-spent"
        >{{ spent() | money }} spent this month</span
      >
    </section>
  `,
})
export class OverviewView {
  private readonly store = inject(Store);
  private readonly month = monthKeyOf(new Date());

  protected readonly budget = computed(() => totalBudget(this.store.categories()));
  protected readonly spent = computed(() => monthTotal(this.store.transactions(), this.month));
}

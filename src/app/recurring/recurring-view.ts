import { Component, computed, inject } from '@angular/core';
import { MoneyPipe } from '../data/money.pipe';
import { monthlyTotal, scheduleText } from '../data/recurrence';
import { Store } from '../data/store';

@Component({
  selector: 'app-recurring-view',
  imports: [MoneyPipe],
  styleUrl: './recurring-view.css',
  templateUrl: './recurring-view.html',
})
export class RecurringView {
  private readonly store = inject(Store);

  protected readonly total = computed(() => monthlyTotal(this.store.recurring()));
  protected readonly rows = computed(() => {
    const categories = new Map(this.store.categories().map((c) => [c.id, c]));
    return this.store
      .recurring()
      .map((item) => ({
        item,
        category: categories.get(item.categoryId),
        schedule: scheduleText(item),
      }))
      .sort((a, b) => a.item.nextDue.localeCompare(b.item.nextDue));
  });
}

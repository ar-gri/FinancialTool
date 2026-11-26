import { Component, computed, inject } from '@angular/core';
import { categorySpend } from '../data/selectors';
import { MoneyPipe } from '../data/money.pipe';
import { Store } from '../data/store';
import { monthKeyOf } from './category-options';

@Component({
  selector: 'app-categories-view',
  imports: [MoneyPipe],
  styleUrl: './categories-view.css',
  templateUrl: './categories-view.html',
})
export class CategoriesView {
  private readonly store = inject(Store);

  /** The month shown on the cards: the current calendar month. */
  protected readonly month = monthKeyOf(new Date());
  protected readonly cards = computed(() =>
    categorySpend(this.store.categories(), this.store.transactions(), this.month),
  );
}

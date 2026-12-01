import { Component, computed, inject, signal } from '@angular/core';
import { MoneyPipe } from '../data/money.pipe';
import {
  monthlyAverage,
  totalBudget,
  yearCategoryShares,
  yearMonthTotals,
} from '../data/selectors';
import { Store } from '../data/store';
import { EmptyState } from '../ui/empty-state';
import { HeaderEvents } from '../header-events';

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

@Component({
  selector: 'app-annual-view',
  imports: [EmptyState, MoneyPipe],
  styleUrl: './annual-view.css',
  templateUrl: './annual-view.html',
})
export class AnnualView {
  private readonly store = inject(Store);
  protected readonly headerEvents = inject(HeaderEvents);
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

  /** Chart scale: the larger of the highest month and the budget, so the budget line fits. */
  private readonly scaleCents = computed(() => Math.max(this.budgetCents(), ...this.monthTotals()));

  /** Budget line height in percent of the chart; `null` without a budget. */
  protected readonly budgetLine = computed(() =>
    this.budgetCents() > 0 ? (this.budgetCents() / this.scaleCents()) * 100 : null,
  );

  /**
   * One entry per month. Months after today have no bar; months without spend get a minimal one.
   */
  protected readonly bars = computed(() => {
    const currentYear = this.today.getFullYear();
    const currentMonth = this.today.getMonth() + 1;
    const scale = this.scaleCents();
    return this.monthTotals().map((cents, i) => {
      const month = i + 1;
      const future =
        this.year() > currentYear || (this.year() === currentYear && month > currentMonth);
      return {
        label: MONTH_LABELS[i],
        cents,
        future,
        current: this.year() === currentYear && month === currentMonth,
        empty: cents === 0,
        height: scale > 0 ? (cents / scale) * 100 : 0,
      };
    });
  });

  /** Category rows with the display fields resolved; Other has no category. */
  protected readonly categoryRows = computed(() =>
    yearCategoryShares(this.store.categories(), this.store.transactions(), this.year()).map(
      (s) => ({
        key: s.category?.id ?? 'other',
        name: s.category?.name ?? 'Other',
        icon: s.category?.icon ?? '…',
        color: s.category?.color ?? 'var(--color-surface-deep)',
        spentCents: s.spentCents,
        percent: Math.round(s.share * 100),
      }),
    ),
  );

  /** Screen-reader text with every month's figure, since the bars themselves carry no text. */
  protected readonly chartLabel = computed(() =>
    this.bars()
      .map((b) => {
        if (b.future) return `${b.label} no data`;
        const amount = new MoneyPipe().transform(b.cents);
        return `${b.label} ${amount}${b.current ? ' (current month)' : ''}`;
      })
      .join(', '),
  );

  protected changeYear(delta: number): void {
    this.year.update((y) => y + delta);
  }
}

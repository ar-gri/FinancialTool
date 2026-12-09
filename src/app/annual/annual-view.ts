import { Component, computed, inject, signal } from '@angular/core';
import { MoneyPipe } from '../data/money.pipe';
import {
  categoryComparison,
  ComparisonReference,
  monthlyAverage,
  totalBudget,
  yearCategoryShares,
  yearMonthTotals,
} from '../data/selectors';
import { formatMonthKey } from '../data/month';
import { Store } from '../data/store';
import { HeaderEvents } from '../header-events';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { EmptyState } from '../ui/empty-state';
import { Icon } from '../ui/icon';

@Component({
  selector: 'app-annual-view',
  imports: [Icon, EmptyState, MoneyPipe, TPipe],
  styleUrl: './annual-view.css',
  templateUrl: './annual-view.html',
})
export class AnnualView {
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);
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
    const locale = this.i18n.locale();
    const currentYear = this.today.getFullYear();
    const currentMonth = this.today.getMonth() + 1;
    const scale = this.scaleCents();
    return this.monthTotals().map((cents, i) => {
      const month = i + 1;
      const future =
        this.year() > currentYear || (this.year() === currentYear && month > currentMonth);
      return {
        label: new Date(2000, i, 1).toLocaleDateString(locale, { month: 'short' }),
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
        name: s.category?.name ?? this.i18n.t('annual.other'),
        icon: s.category?.icon ?? 'more',
        color: s.category?.color ?? 'var(--color-surface-deep)',
        spentCents: s.spentCents,
        percent: Math.round(s.share * 100),
      }),
    ),
  );

  /** Screen-reader text with every month's figure, since the bars themselves carry no text. */
  protected readonly chartAria = computed(() =>
    this.i18n.t('annual.chartAria', { months: this.chartLabel() }),
  );

  protected readonly chartLabel = computed(() =>
    this.bars()
      .map((b) => {
        if (b.future) return this.i18n.t('annual.noData', { month: b.label });
        const amount = new MoneyPipe().transform(b.cents);
        return `${b.label} ${amount}${b.current ? ' ' + this.i18n.t('annual.currentMonth') : ''}`;
      })
      .join(', '),
  );

  /** Month (1 to 12) the comparison looks at: the current month this year, else December. */
  protected readonly compareMonth = signal(this.defaultCompareMonth(this.year()));
  protected readonly reference = signal<ComparisonReference>('previous');

  protected readonly compareMonthOptions = computed(() => {
    const locale = this.i18n.locale();
    return Array.from({ length: 12 }, (_, i) => ({
      value: i + 1,
      label: new Date(2000, i, 1).toLocaleDateString(locale, { month: 'long' }),
      disabled: this.isFuture(this.year(), i + 1),
    }));
  });

  /** One row per category with the difference to the reference; `diff` is `null` without data. */
  protected readonly comparisonRows = computed(() =>
    categoryComparison(
      this.store.categories(),
      this.store.transactions(),
      formatMonthKey(this.year(), this.compareMonth()),
      this.reference(),
    ).map((c) => ({
      key: c.category.id,
      name: c.category.name,
      icon: c.category.icon,
      color: c.category.color,
      spentCents: c.spentCents,
      diffCents: c.diffCents,
      percent: c.diffRatio === null ? null : Math.round(c.diffRatio * 100),
      trend: c.diffCents === null || c.diffCents === 0 ? 'flat' : c.diffCents > 0 ? 'up' : 'down',
    })),
  );

  protected changeYear(delta: number): void {
    this.year.update((y) => y + delta);
    this.compareMonth.set(this.defaultCompareMonth(this.year()));
  }

  protected setCompareMonth(event: Event): void {
    this.compareMonth.set(Number((event.target as HTMLSelectElement).value));
  }

  private defaultCompareMonth(year: number): number {
    return year === this.today.getFullYear() ? this.today.getMonth() + 1 : 12;
  }

  private isFuture(year: number, month: number): boolean {
    const currentYear = this.today.getFullYear();
    return year > currentYear || (year === currentYear && month > this.today.getMonth() + 1);
  }
}

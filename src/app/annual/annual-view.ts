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
import { Card } from '../ui/card';
import { Field } from '../ui/field';
import { Icon } from '../ui/icon';
import { Skeleton } from '../ui/skeleton';
import { Stat } from '../ui/stat';
import { Button } from '../ui/button';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';
import { PageHeader } from '../ui/page-header';

@Component({
  selector: 'app-annual-view',
  imports: [
    PageHeader,
    Card,
    Field,
    Button,
    Skeleton,
    Icon,
    EmptyState,
    MoneyPipe,
    Stat,
    TPipe,
    List,
    ListRow,
  ],
  styleUrl: './annual-view.css',
  templateUrl: './annual-view.html',
})
export class AnnualView {
  private readonly store = inject(Store);
  protected readonly loading = this.store.loading;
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
  /**
   * Budget of each month of the year, January first: the limits that applied back then, so a
   * later change does not rewrite past months.
   */
  private readonly monthBudgets = computed(() =>
    Array.from({ length: 12 }, (_, i) =>
      totalBudget(this.store.categories(), formatMonthKey(this.year(), i + 1)),
    ),
  );
  /** Months whose bars are drawn: up to the current month this year, all of a past year. */
  private readonly shownMonths = computed(() =>
    Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => !this.isFuture(this.year(), m)),
  );
  /**
   * Monthly budget: the one of the latest month shown (the current month this year, December of
   * a past year); the current budget for a future year.
   */
  protected readonly budgetCents = computed(() => {
    const shown = this.shownMonths();
    return shown.length > 0
      ? this.monthBudgets()[shown[shown.length - 1] - 1]
      : totalBudget(this.store.categories());
  });
  /** Whether the budget changed during the months shown; the chart then marks it per month. */
  protected readonly budgetVaries = computed(
    () => new Set(this.shownMonths().map((m) => this.monthBudgets()[m - 1])).size > 1,
  );

  /** Chart scale: the larger of the highest month and the budget, so the budget line fits. */
  private readonly scaleCents = computed(() =>
    Math.max(
      this.budgetCents(),
      ...this.shownMonths().map((m) => this.monthBudgets()[m - 1]),
      ...this.monthTotals(),
    ),
  );

  /** Budget line height in percent of the chart; `null` without a budget or when it varies. */
  protected readonly budgetLine = computed(() =>
    this.budgetCents() > 0 && !this.budgetVaries()
      ? (this.budgetCents() / this.scaleCents()) * 100
      : null,
  );

  /**
   * One entry per month. Months after today have no bar; months without spend get a minimal one.
   */
  protected readonly bars = computed(() => {
    const locale = this.i18n.locale();
    const currentYear = this.today.getFullYear();
    const currentMonth = this.today.getMonth() + 1;
    const scale = this.scaleCents();
    const budgets = this.monthBudgets();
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
        budgetCents: budgets[i],
        /** Height of this month's budget mark in percent; `null` without a budget that month. */
        budgetHeight: scale > 0 && budgets[i] > 0 ? (budgets[i] / scale) * 100 : null,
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

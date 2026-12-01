import { Component, computed, inject } from '@angular/core';
import { forecastMonthEnd } from '../data/forecast';
import { monthKeyOf } from '../data/month';
import { MoneyPipe } from '../data/money.pipe';
import {
  budgetWarning,
  OVER_RATIO,
  WARNING_RATIO,
  totalBudget,
  categorySpend,
  monthOf,
  monthTotal,
  recentTransactions,
} from '../data/selectors';
import { Store } from '../data/store';
import { HeaderEvents } from '../header-events';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { EmptyState } from '../ui/empty-state';

@Component({
  selector: 'app-overview-view',
  imports: [EmptyState, MoneyPipe, TPipe],
  styleUrl: './overview-view.css',
  templateUrl: './overview-view.html',
})
export class OverviewView {
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  protected readonly headerEvents = inject(HeaderEvents);

  /** The month shown: the one picked in the header. */
  protected readonly month = this.store.selectedMonth;
  protected readonly spends = computed(() =>
    categorySpend(this.store.categories(), this.store.transactions(), this.month()),
  );

  protected readonly spentCents = computed(() =>
    monthTotal(this.store.transactions(), this.month()),
  );
  protected readonly budgetCents = computed(() => totalBudget(this.store.categories()));
  /** Negative when the month is over budget. */
  protected readonly remainingCents = computed(() => this.budgetCents() - this.spentCents());
  /** Bar fill in percent, capped at 100; 0 without a budget. */
  protected readonly budgetFill = computed(() =>
    this.budgetCents() > 0 ? Math.min(100, (this.spentCents() / this.budgetCents()) * 100) : 0,
  );

  /**
   * Month-end projection; `null` without a budget, since there is nothing to project against,
   * and for any month but the current one.
   */
  protected readonly forecast = computed(() => {
    const now = new Date();
    if (this.budgetCents() <= 0 || this.month() !== monthKeyOf(now)) return null;
    const today = `${this.month()}-${String(now.getDate()).padStart(2, '0')}`;
    const f = forecastMonthEnd(
      this.store.transactions(),
      this.store.recurring(),
      this.budgetCents(),
      today,
    );
    return {
      ...f,
      negative: f.forecastCents < 0,
      absCents: Math.abs(f.forecastCents),
    };
  });

  protected readonly hasTransactions = computed(() =>
    this.store.transactions().some((t) => monthOf(t.date) === this.month()),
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
      over: (s.usedRatio ?? 0) >= OVER_RATIO,
      warn: (s.usedRatio ?? 0) >= WARNING_RATIO && (s.usedRatio ?? 0) < OVER_RATIO,
    })),
  );

  /** The five newest transactions of the month, with their category resolved; the note is the display name. */
  protected readonly recent = computed(() => {
    const categories = new Map(this.store.categories().map((c) => [c.id, c]));
    return recentTransactions(
      this.store.transactions().filter((t) => monthOf(t.date) === this.month()),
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
    const over = ratio >= OVER_RATIO;
    return {
      name: worst.category.name,
      over,
      text: this.i18n.t(over ? 'overview.warningOver' : 'overview.warningAt', {
        name: worst.category.name,
        percent,
      }),
    };
  });

  protected shortDate(isoDate: string): string {
    return this.i18n.formatShortDate(isoDate);
  }
}

import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  inject,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { parseEuros } from '../budgets/parse-euros';
import {
  actualSpendCurve,
  categoryForecastChart,
  budgetSpendCurve,
  expectedSpendCurve,
  forecastMonthEnd,
} from '../data/forecast';
import { monthKeyOf, parseMonthKey } from '../data/month';
import { daysInMonth } from '../data/recurrence';
import { MoneyPipe } from '../data/money.pipe';
import {
  budgetWarning,
  isVariableCategory,
  OVER_RATIO,
  warningRatioOf,
  limitInMonth,
  totalBudget,
  categorySpend,
  sortBySpent,
  monthOf,
  monthTotal,
  pocketCarryIn,
  pocketMoneyTotal,
  pocketSpentBy,
  pocketSpentTotal,
} from '../data/selectors';
import { Store } from '../data/store';
import { ReflectionFlow } from '../reflection/reflection-flow';
import { HeaderEvents } from '../header-events';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { AnimatedMoney } from '../ui/animated-money';
import { EmptyState } from '../ui/empty-state';
import { Field } from '../ui/field';
import { Icon } from '../ui/icon';
import { Skeleton } from '../ui/skeleton';
import { Stat } from '../ui/stat';
import { ComdirectSync } from '../comdirect/comdirect-sync';
import { HomeSections } from './home-sections';
import { revealDetails } from './reveal-details';
import { MonthStrip } from './month-strip';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ChartSeries, LineChart } from '../ui/line-chart';

/** Look of the pocket money row and donut segment; it is not a user category. */
const POCKET_MONEY = { id: 'pocket-money', icon: 'coin', color: '#c9b8e8' };

import { ProgressBar } from '../ui/progress-bar';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';
import { PageHeader } from '../ui/page-header';

/** Up to this many variable categories get one button each; more use a dropdown. */
const MAX_CATEGORY_BUTTONS = 10;

@Component({
  selector: 'app-overview-view',
  imports: [
    PageHeader,
    Button,
    Card,
    LineChart,
    NgTemplateOutlet,
    MonthStrip,
    Skeleton,
    Icon,
    EmptyState,
    Field,
    MoneyPipe,
    ProgressBar,
    RouterLink,
    Stat,
    TPipe,
    AnimatedMoney,
    List,
    ListRow,
  ],
  styleUrl: './overview-view.css',
  templateUrl: './overview-view.html',
})
export class OverviewView {
  private readonly store = inject(Store);
  protected readonly loading = this.store.loading;
  private readonly i18n = inject(I18n);
  private readonly comdirect = inject(ComdirectSync);
  protected readonly headerEvents = inject(HeaderEvents);
  protected readonly sections = inject(HomeSections);
  private readonly injector = inject(Injector);

  /** Opens or closes one person's details; opening scrolls them into view once they are rendered. */
  protected togglePocket(id: string, toggle: HTMLElement, details: HTMLElement): void {
    const opening = !this.sections.isPocketOpen(id);
    this.sections.togglePocket(id);
    if (!opening) return;
    afterNextRender(() => revealDetails(toggle, details), { injector: this.injector });
  }

  /** Current balance of the comdirect checking accounts; `null` until a sync delivered one. Not tied to the month shown. */
  protected readonly balanceCents = this.comdirect.balanceCents;
  /** Where a bank is connectable the card stays visible and shows a dash until a balance arrives. */
  protected readonly bankAvailable = this.comdirect.available;

  /** The month shown: the one picked in the header. */
  protected readonly month = this.store.selectedMonth;
  private readonly reflection = inject(ReflectionFlow);

  /** The goal from last month's reflection; it applies to the current month only. */
  protected readonly nextGoal = computed(() =>
    this.month() === this.reflection.currentMonth ? this.reflection.nextGoal() : null,
  );
  protected readonly spends = computed(() =>
    categorySpend(this.store.categories(), this.store.transactions(), this.month()),
  );

  /** Pocket money is paid every month and counts as spent, like a category. Entries have no history: a changed amount applies to every month shown. */
  protected readonly pocketCents = computed(() => pocketMoneyTotal(this.store.pocketMoney()));
  protected readonly spentCents = computed(
    () => monthTotal(this.store.transactions(), this.month()) + this.pocketCents(),
  );
  /** The budget that applied in the month shown; a later change does not rewrite past months. */
  protected readonly budgetCents = computed(() =>
    totalBudget(this.store.categories(), this.month()),
  );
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
      this.store.categories(),
      this.store.recurring(),
      this.budgetCents() - this.pocketCents(),
      today,
    );
    return {
      ...f,
      negative: f.forecastCents < 0,
      absCents: Math.abs(f.forecastCents),
    };
  });

  private readonly money = new MoneyPipe();
  protected readonly formatMoney = (cents: number) => this.money.transform(cents);

  private readonly daysInShownMonth = computed(() => {
    const { year, month } = parseMonthKey(this.month());
    return daysInMonth(year, month);
  });

  /** Expected cumulative spend per day of the calendar month we are in now; `null` while there is nothing to project. */
  private readonly currentMonthCurve = computed(() => {
    const now = new Date();
    if (this.loading()) return null;
    const today = `${monthKeyOf(now)}-${String(now.getDate()).padStart(2, '0')}`;
    const budgetCents = totalBudget(this.store.categories(), monthKeyOf(now));
    const curve =
      budgetCents > 0
        ? this.budgetCurve(budgetCents, now)
        : expectedSpendCurve(
            this.store.transactions(),
            this.store.categories(),
            this.store.recurring(),
            today,
            this.pocketCents(),
          );
    return curve[curve.length - 1] > 0 ? curve : null;
  });

  /** With a budget the curve starts at the fixed-cost limits (paid early in the month) and climbs to the budget. */
  private budgetCurve(budgetCents: number, now: Date): number[] {
    const month = monthKeyOf(now);
    const fixedCents = this.store
      .categories()
      .filter((c) => !isVariableCategory(c))
      .reduce((sum, c) => sum + (limitInMonth(c, month) ?? 0), 0);
    return budgetSpendCurve(
      budgetCents,
      fixedCents,
      now.getFullYear(),
      now.getMonth() + 1,
      this.pocketCents(),
    );
  }

  /**
   * The forecast of a month is stored while it is current, so a past month can still show it. The
   * curve does not depend on what is stored, so writing it back cannot retrigger this effect, and
   * the store skips a write when nothing changed. The store is read untracked so the effect only follows the curve.
   */
  private readonly saveCurrentForecast = effect(() => {
    const curve = this.currentMonthCurve();
    if (curve) untracked(() => this.store.saveForecast(monthKeyOf(new Date()), curve));
  });

  /** Expected against actual spend per day of the shown month; `null` when there is nothing to draw. */
  protected readonly chart = computed(() => {
    const month = this.month();
    const days = this.daysInShownMonth();
    const isCurrent = month === monthKeyOf(new Date());
    const stored = isCurrent ? this.currentMonthCurve() : (this.store.forecasts()[month] ?? null);
    // A curve of another length (for example from a damaged file) cannot be drawn against this month's days.
    const expected = stored?.length === days ? stored : null;
    const lastDay = isCurrent ? new Date().getDate() : days;
    const actual = actualSpendCurve(this.store.transactions(), month, lastDay, this.pocketCents());
    if (!expected && !actual.some((cents) => cents > 0)) return null;
    const series: ChartSeries[] = [];
    if (expected) {
      series.push({
        id: 'expected',
        label: this.i18n.t('overview.monthChartExpected'),
        values: expected,
        dashed: true,
      });
    }
    series.push({
      id: 'actual',
      label: this.i18n.t('overview.monthChartActual'),
      // Days still to come have no actual spend yet, so the line stops at today.
      values: [...actual, ...Array<null>(days - lastDay).fill(null)],
    });
    return {
      series,
      hasForecast: expected !== null,
      xLabels: Array.from({ length: days }, (_, i) => String(i + 1)),
    };
  });

  /** Category the forecast chart shows; empty means all variable categories together. */
  protected readonly MAX_CATEGORY_BUTTONS = MAX_CATEGORY_BUTTONS;
  protected readonly chartCategoryId = signal('');
  protected readonly variableCategories = computed(() =>
    this.store.categories().filter(isVariableCategory),
  );

  /** Day numbers of the month shown, the x axis of the forecast chart. */
  protected readonly chartLabels = computed(() => {
    const { year, month } = parseMonthKey(this.month());
    return Array.from({ length: daysInMonth(year, month) }, (_, i) => String(i + 1));
  });

  /** Cumulative variable spend against the expected pace; `null` when there is no forecast. */
  protected readonly categoryChart = computed(() => {
    if (!this.forecast()) return null;
    const now = new Date();
    const today = `${this.month()}-${String(now.getDate()).padStart(2, '0')}`;
    const { actual, expected } = categoryForecastChart(
      this.store.transactions(),
      this.store.categories(),
      this.chartCategoryId() || null,
      today,
    );
    return [
      { id: 'actual', label: this.i18n.t('overview.chartActual'), values: actual },
      {
        id: 'expected',
        label: this.i18n.t('overview.chartExpected'),
        values: expected,
        dashed: true,
      },
    ];
  });

  /** Link to the expenses of the shown month that feed the forecast, so without fixed-cost categories. Pocket money counts as spent but is no transaction, so the list totals less than the spent amount when it is set. */
  protected readonly spentQuery = computed(() => {
    const { year, month } = parseMonthKey(this.month());
    return {
      kind: 'expense',
      fixed: 'exclude',
      from: `${this.month()}-01`,
      to: `${this.month()}-${String(daysInMonth(year, month)).padStart(2, '0')}`,
    };
  });

  /** Link to the expenses of one category in the shown month. */
  protected categoryQuery(categoryId: string) {
    return { ...this.spentQuery(), fixed: null, category: categoryId };
  }

  protected readonly hasTransactions = computed(() =>
    this.store.transactions().some((t) => monthOf(t.date) === this.month()),
  );

  /** The breakdown shows when there is anything to break down: expenses or pocket money. */
  protected readonly hasSpend = computed(() => this.hasTransactions() || this.pocketCents() > 0);

  /** Donut segments in category order, pocket money last; entries without spend are left out. */
  protected readonly segments = computed(() => {
    const total = this.spentCents();
    const parts = this.spends().map((s) => ({
      id: s.category.id,
      name: s.category.name,
      color: s.category.color,
      spentCents: s.spentCents,
    }));
    parts.push({
      id: POCKET_MONEY.id,
      name: this.i18n.t('pocket.category'),
      color: POCKET_MONEY.color,
      spentCents: this.pocketCents(),
    });
    let offset = 0;
    return parts
      .filter((p) => p.spentCents > 0)
      .map((p) => {
        const share = (p.spentCents / total) * 100;
        const segment = {
          id: p.id,
          name: p.name,
          color: p.color,
          spentCents: p.spentCents,
          share,
          percent: Math.round(share),
          offset,
        };
        offset += share;
        return segment;
      });
  });

  private readonly hoveredId = signal<string | null>(null);
  protected readonly selectedId = signal<string | null>(null);
  /** The segment shown in the donut center: the one under the pointer or focus, else the clicked one. */
  protected readonly activeSegment = computed(() => {
    const id = this.hoveredId() ?? this.selectedId();
    return this.segments().find((s) => s.id === id) ?? null;
  });

  /** Zero or one segment; tracking by id re-creates the content on each change so its CSS animation replays. */
  protected readonly activeSegments = computed(() => {
    const active = this.activeSegment();
    return active ? [active] : [];
  });

  protected hoverSegment(id: string | null): void {
    this.hoveredId.set(id);
  }

  /** A finger gives feedback on touch-down, before the click that selects the segment. */
  protected touchSegment(event: PointerEvent, id: string): void {
    if (event.pointerType === 'touch') this.hoveredId.set(id);
  }

  /** The legend row of the segment that is shown in the donut center. */
  protected isActive(id: string): boolean {
    return this.activeSegment()?.id === id;
  }

  /** Clicking the selected segment again clears the selection. */
  protected toggleSegment(id: string): void {
    this.hoveredId.set(null);
    this.selectedId.update((current) => (current === id ? null : id));
  }

  /** This month's amounts spent from the pocket money, newest first. They are not transactions. */
  protected readonly pocketSpends = computed(() =>
    this.store
      .pocketSpends()
      .filter((s) => monthOf(s.date) === this.month())
      .reverse()
      .sort((a, b) => b.date.localeCompare(a.date)),
  );
  protected readonly pocketSpentCents = computed(() =>
    pocketSpentTotal(this.store.pocketSpends(), this.month()),
  );
  /**
   * Leftover pocket money each person carries into the shown month. It was already counted as spent
   * in the month it was paid, so it adds to what can be spent from the pocket money, not to the
   * month's spent amount.
   */
  private readonly pocketCarries = computed(
    () =>
      new Map(
        this.store
          .pocketMoney()
          .map((e) => [e.id, pocketCarryIn(e, this.store.pocketSpends(), this.month())]),
      ),
  );
  protected readonly pocketCarryCents = computed(() =>
    [...this.pocketCarries().values()].reduce((sum, c) => sum + c, 0),
  );
  /** This month's pocket money plus what was carried over. */
  protected readonly pocketAvailableCents = computed(
    () => this.pocketCents() + this.pocketCarryCents(),
  );
  /** Negative when more was spent than the pocket money available this month. */
  protected readonly pocketLeftCents = computed(
    () => this.pocketAvailableCents() - this.pocketSpentCents(),
  );
  /** Person whose spend form last got an invalid amount. */
  protected readonly pocketInvalid = signal<{ id: string; note: boolean; amount: boolean } | null>(
    null,
  );
  /** Per person: what they have left this month (carry-over included, negative when over), spent amount and entries. */
  protected readonly pocketPeople = computed(() =>
    this.store.pocketMoney().map((e) => {
      const carryCents = this.pocketCarries().get(e.id) ?? 0;
      const spentCents = pocketSpentBy(this.store.pocketSpends(), e.id, this.month());
      const availableCents = e.amountCents + carryCents;
      return {
        id: e.id,
        name: e.name,
        carryCents,
        spentCents,
        availableCents,
        leftCents: availableCents - spentCents,
        spends: this.pocketSpends().filter((s) => s.pocketId === e.id),
      };
    }),
  );
  /** Spends without a person (older data); they only count toward the card total. */
  protected readonly pocketUnassignedSpends = computed(() => {
    const ids = new Set(this.store.pocketMoney().map((e) => e.id));
    return this.pocketSpends().filter((s) => !s.pocketId || !ids.has(s.pocketId));
  });

  protected readonly pocketRow = computed(() =>
    this.pocketCents() > 0 ? { ...POCKET_MONEY, spentCents: this.pocketCents() } : null,
  );

  protected readonly rows = computed(() =>
    sortBySpent(this.spends()).map((s) => ({
      ...s,
      percent: s.usedRatio === null ? null : Math.round(s.usedRatio * 100),
      over: !s.category.paused && (s.usedRatio ?? 0) >= OVER_RATIO,
      warn:
        !s.category.paused &&
        (s.usedRatio ?? 0) >= warningRatioOf(s.category) &&
        (s.usedRatio ?? 0) < OVER_RATIO,
    })),
  );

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

  /** Records a pocket money spend of the given person dated today, or the 1st when a past month is shown. */
  protected addPocketSpend(pocketId: string, note: Field, amount: Field): void {
    const cents = parseEuros(amount.nativeElement.value);
    const noteText = note.nativeElement.value;
    const noteMissing = noteText.trim() === '';
    const now = new Date();
    const date =
      this.month() === monthKeyOf(now)
        ? `${this.month()}-${String(now.getDate()).padStart(2, '0')}`
        : `${this.month()}-01`;
    const saved =
      !noteMissing &&
      cents !== null &&
      this.store.addPocketSpend(cents, noteText, date, pocketId) !== null;
    if (!saved) {
      this.pocketInvalid.set({ id: pocketId, note: noteMissing, amount: cents === null });
      (noteMissing ? note : amount).focus();
      return;
    }
    this.pocketInvalid.set(null);
    amount.reset();
    note.reset();
  }

  protected removePocketSpend(id: string): void {
    this.store.removePocketSpend(id);
  }

  protected shortDate(isoDate: string): string {
    return this.i18n.formatShortDate(isoDate);
  }
}

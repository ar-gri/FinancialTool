import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Field } from '../ui/field';
import { seedIdOf } from '../data/category-dedupe';
import { MonthKey } from '../data/model';
import { MoneyPipe } from '../data/money.pipe';
import { monthKeyOf, parseMonthKey } from '../data/month';
import { isVariableCategory, limitInMonth } from '../data/selectors';
import { I18n } from '../i18n/i18n';
import { Store } from '../data/store';
import { canStartSwipe, swipeDirection } from '../swipe';
import { TPipe } from '../i18n/t.pipe';
import { Dialog } from '../ui/dialog';
import { CategoryTab } from './category-tab';
import { formatEuros, parseEuros } from './parse-euros';
import { Button } from '../ui/button';
import { Tabs, TabItem } from '../ui/tabs';
import { Toggle } from '../ui/toggle';

/** Lowest and highest warning share the user can pick, in percent. */
const WARNING_MIN = 50;
const WARNING_MAX = 99;

/**
 * Options of one budget, opened by a click on its card: limit, fixed or variable cost, carry-over
 * of unspent budget, warning share, pause and reset of the carried amount, and deleting the
 * budget. Toggles save at once; the limit and the warning share save on Enter or when the field
 * loses focus. Deleting asks where the bookings, rules and keywords of the budget move to; the
 * default is the Other category.
 */
@Component({
  selector: 'app-budget-options-dialog',
  imports: [Tabs, Toggle, Field, Button, CategoryTab, Dialog, TPipe],
  styleUrl: './budget-options-dialog.css',
  templateUrl: './budget-options-dialog.html',
})
export class BudgetOptionsDialog {
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);

  /** The category to edit; `null` creates a new one and shows only the category tab. */
  readonly categoryId = input.required<string | null>();
  /** The month shown on the budgets view; "reset carry-over" applies up to and including it. */
  readonly month = input.required<MonthKey>();
  readonly closed = output<void>();

  protected readonly tab = signal<'budget' | 'category'>('budget');
  protected readonly tabs = computed<TabItem[]>(() => [
    { id: 'budget', label: this.i18n.t('budgetOptions.tabBudget'), testId: 'tab-budget' },
    { id: 'category', label: this.i18n.t('budgetOptions.tabCategory'), testId: 'tab-category' },
  ]);
  protected readonly creating = computed(() => this.categoryId() === null);
  protected readonly showCategoryTab = computed(() => this.creating() || this.tab() === 'category');
  /**
   * The category tab holds dozens of colour and icon buttons plus the keyword editor. Building them
   * while the dialog opens stalls the first frames, so the tab is only built once it is shown.
   */
  private readonly categoryTabVisited = signal(false);
  protected readonly categoryTabBuilt = computed(
    () => this.showCategoryTab() || this.categoryTabVisited(),
  );

  protected readonly category = computed(
    () => this.store.categories().find((c) => c.id === this.categoryId()) ?? null,
  );
  /** Id of the category on the budget tab; empty while a new category is being created. */
  private readonly id = computed(() => this.category()?.id ?? '');
  protected readonly variable = computed(() => {
    const category = this.category();
    return category ? isVariableCategory(category) : true;
  });
  /**
   * When a past month is shown: the field edits the current limit, which applies from the current
   * month on, while the month shown keeps the limit it had. `null` for the current and later months.
   */
  protected readonly pastLimitNote = computed(() => {
    const category = this.category();
    const current = monthKeyOf(new Date());
    if (!category || this.month() >= current) return null;
    const shown = parseMonthKey(this.month());
    const now = parseMonthKey(current);
    const limit = limitInMonth(category, this.month());
    return {
      from: this.i18n.formatMonthYear(now.year, now.month),
      month: this.i18n.formatMonthYear(shown.year, shown.month),
      amount: limit ? new MoneyPipe().transform(limit) : this.i18n.t('budgets.statusNone'),
    };
  });
  protected readonly limitInvalid = signal(false);
  protected readonly warningInvalid = signal(false);
  /** Chosen target while the delete prompt is open; `null` while it is closed. */
  protected readonly moveTarget = signal<string | null>(null);
  protected readonly moveOptions = computed(() =>
    this.store.categories().filter((c) => c.id !== this.categoryId()),
  );
  protected readonly canDelete = computed(() => this.moveOptions().length > 0);
  protected readonly warningMin = WARNING_MIN;
  protected readonly warningMax = WARNING_MAX;

  constructor() {
    // Back (browser, swipe or the Android back button) closes the dialog: it owns one history entry.
    window.history.pushState(null, '');
    let pushed = true;
    const onPop = () => {
      pushed = false;
      this.closed.emit();
    };
    window.addEventListener('popstate', onPop);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('popstate', onPop);
      if (pushed) window.history.back();
    });

    // The category can disappear while the dialog is open (deleted, or a sync replaced the data).
    effect(() => {
      if (!this.creating() && !this.category()) this.closed.emit();
    });
    effect(() => {
      if (this.showCategoryTab()) this.categoryTabVisited.set(true);
    });
  }

  /** Where the finger went down on the tab panel; `null` when this touch cannot be a swipe. */
  private swipeStart: { x: number; y: number } | null = null;

  protected onSwipeStart(event: TouchEvent): void {
    const touch = event.touches[0];
    // The panel is the boundary, so the dialog's own role does not veto the swipe (the app shell
    // relies on that role to ignore everything inside a dialog).
    const eligible =
      !this.creating() &&
      event.touches.length === 1 &&
      canStartSwipe(event.target, event.currentTarget as Element);
    this.swipeStart = eligible && touch ? { x: touch.clientX, y: touch.clientY } : null;
  }

  protected onSwipeCancel(): void {
    this.swipeStart = null;
  }

  protected onSwipeEnd(event: TouchEvent): void {
    const start = this.swipeStart;
    const touch = event.changedTouches[0];
    this.swipeStart = null;
    if (!start || !touch) return;
    // A swipe to the left (+1) leads to the next tab, to the right (-1) to the previous one.
    const direction = swipeDirection(touch.clientX - start.x, touch.clientY - start.y);
    const order = this.tabs().map((t) => t.id);
    const next = order[order.indexOf(this.tab()) + direction];
    if (direction !== 0 && next) this.tab.set(next as 'budget' | 'category');
  }

  protected euros(cents: number | null | undefined): string {
    if (cents === null || cents === undefined) return '';
    return formatEuros(cents);
  }

  /** Saves the typed limit; an empty field removes it. Invalid input keeps the dialog open. */
  protected saveLimit(text: string): void {
    const trimmed = text.trim();
    const cents = trimmed === '' ? null : parseEuros(trimmed);
    if (trimmed !== '' && cents === null) {
      this.limitInvalid.set(true);
      return;
    }
    if (cents === this.category()?.monthlyLimitCents) {
      this.limitInvalid.set(false);
      return;
    }
    this.limitInvalid.set(!this.store.setCategoryLimit(this.id(), cents));
  }

  /** Saves the warning share in percent; an empty field restores the default. */
  protected saveWarning(text: string): void {
    const trimmed = text.trim().replace('%', '');
    const percent = trimmed === '' ? null : Number(trimmed);
    if (percent === (this.category()?.warningPercent ?? null)) {
      this.warningInvalid.set(false);
      return;
    }
    this.warningInvalid.set(!this.store.setCategoryWarningPercent(this.id(), percent));
  }

  protected setVariable(variable: boolean): void {
    this.store.setCategoryVariable(this.id(), variable);
  }

  protected setRollover(on: boolean): void {
    this.store.setCategoryRollover(this.id(), on);
  }

  protected setPaused(paused: boolean): void {
    this.store.setCategoryPaused(this.id(), paused);
  }

  protected resetRollover(): void {
    this.store.resetCategoryRollover(this.id(), this.month());
  }

  protected requestDelete(): void {
    const options = this.moveOptions();
    if (options.length === 0) return;
    this.moveTarget.set((options.find((c) => seedIdOf(c) === 'other') ?? options[0]).id);
  }

  protected confirmDelete(): void {
    const target = this.moveTarget();
    if (target && this.store.deleteCategory(this.id(), target, true)) {
      this.closed.emit();
    }
  }
}

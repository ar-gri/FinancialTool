import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { formatEuros, parseEuros } from '../budgets/parse-euros';
import { Cents, Reflection, Transaction } from '../data/model';
import { MoneyPipe } from '../data/money.pipe';
import { parseMonthKey } from '../data/month';
import { Store } from '../data/store';
import { TextKey } from '../i18n/en';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Dialog } from '../ui/dialog';
import { Field } from '../ui/field';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';
import { ProgressBar } from '../ui/progress-bar';
import { Radio } from '../ui/radio';
import { Tag } from '../ui/tag';
import { ReflectionFlow } from './reflection-flow';
import {
  biggestExpenses,
  GOAL_SUGGESTIONS,
  monthIncome,
  monthSaved,
  monthSpent,
  overBudgetCategories,
} from './reflection-prefill';

const STEP_COUNT = 6;
const STEP_TITLES = [
  'reflection.income.title',
  'reflection.saved.title',
  'reflection.spent.title',
  'reflection.biggest.title',
  'reflection.over.title',
  'reflection.next.title',
] as const;

/** The month-end reflection: six short Kakeibo steps, with answers prefilled from the month's data. */
@Component({
  selector: 'app-reflection-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Card, Dialog, Field, List, ListRow, MoneyPipe, ProgressBar, Radio, Tag, TPipe],
  styleUrl: './reflection-dialog.css',
  templateUrl: './reflection-dialog.html',
})
export class ReflectionDialog {
  protected readonly flow = inject(ReflectionFlow);
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);

  protected readonly stepCount = STEP_COUNT;
  protected readonly suggestions = GOAL_SUGGESTIONS;
  protected readonly step = signal(0);

  protected readonly incomeText = signal('');
  protected readonly goalText = signal('');
  protected readonly savedText = signal('');
  /** Id of the chosen expense; `null` means none of them. */
  protected readonly biggestId = signal<string | null>(null);
  protected readonly overNote = signal('');
  protected readonly nextGoal = signal('');

  protected readonly monthLabel = computed(() => {
    const { year, month } = parseMonthKey(this.flow.month);
    return this.i18n.formatMonthYear(year, month);
  });
  protected readonly stepTitle = computed(() => STEP_TITLES[this.step()]);
  protected readonly isLast = computed(() => this.step() === STEP_COUNT - 1);

  protected readonly incomeCents = computed(() =>
    monthIncome(this.store.deposits(), this.flow.month),
  );
  protected readonly spentCents = computed(() =>
    monthSpent(this.store.transactions(), this.flow.month),
  );
  protected readonly expenses = computed(() =>
    biggestExpenses(this.store.transactions(), this.flow.month),
  );
  protected readonly overBudget = computed(() =>
    overBudgetCategories(this.store.categories(), this.store.transactions(), this.flow.month),
  );

  /** An amount field is valid when empty (no answer) or a readable amount. */
  protected readonly stepValid = computed(() => {
    const texts = [[this.incomeText(), this.goalText()], [this.savedText()]][this.step()];
    return (texts ?? []).every((text) => amountOf(text) !== null);
  });

  constructor() {
    // Each time the dialog opens it starts again at step 1, with the stored answers or the prefill.
    effect(() => {
      if (this.flow.visible()) untracked(() => this.reset());
    });
  }

  /** The saved choice when it is no longer among the biggest expenses, e.g. because it was deleted. */
  protected readonly missingChoice = computed(() => {
    const id = this.biggestId();
    if (id === null || this.expenses().some((t) => t.id === id)) return null;
    const transaction = this.store.transactions().find((t) => t.id === id);
    if (!transaction) return { id, label: this.i18n.t('reflection.biggest.deleted') };
    return { id, label: this.expenseName(transaction) };
  });

  protected expenseName(transaction: Transaction): string {
    const category = this.store.categories().find((c) => c.id === transaction.categoryId);
    return transaction.note || category?.name || '';
  }

  protected suggestionText(key: TextKey): string {
    return this.i18n.t(key);
  }

  protected shortDate(date: string): string {
    return this.i18n.formatShortDate(date);
  }

  protected isInvalid(text: string): boolean {
    return amountOf(text) === null;
  }

  protected back(): void {
    this.step.update((s) => Math.max(0, s - 1));
  }

  protected next(): void {
    if (!this.stepValid()) return;
    if (this.isLast()) this.finish();
    else this.step.update((s) => s + 1);
  }

  private finish(): void {
    const answers: Omit<Reflection, 'id' | 'status' | 'updatedAt'> = {};
    const income = amountOf(this.incomeText());
    const goal = amountOf(this.goalText());
    const saved = amountOf(this.savedText());
    if (income !== undefined && income !== null) answers.incomeCents = income;
    if (goal !== undefined && goal !== null) answers.savingsGoalCents = goal;
    if (saved !== undefined && saved !== null) answers.savedCents = saved;
    const biggest = this.biggestId();
    if (biggest) answers.biggestExpenseId = biggest;
    const note = this.overNote().trim();
    if (note) answers.overBudgetNote = note;
    const nextGoal = this.nextGoal().trim();
    if (nextGoal) answers.nextGoal = nextGoal;
    this.flow.finish(answers);
  }

  private reset(): void {
    const month = this.flow.month;
    const stored = this.flow.existing();
    const income = stored?.incomeCents ?? this.incomeCents();
    const saved =
      stored?.savedCents ??
      monthSaved(
        this.store.savingsTransfers(),
        this.store.deposits(),
        this.store.transactions(),
        month,
      );
    this.step.set(0);
    this.incomeText.set(textOf(income, stored !== undefined));
    this.goalText.set(textOf(stored?.savingsGoalCents, true));
    this.savedText.set(textOf(saved, stored !== undefined));
    this.biggestId.set(stored?.biggestExpenseId ?? null);
    this.overNote.set(stored?.overBudgetNote ?? '');
    this.nextGoal.set(stored?.nextGoal ?? '');
  }
}

/** `undefined` for an empty field (no answer), `null` for text that is not an amount. */
function amountOf(text: string): Cents | null | undefined {
  return text.trim() === '' ? undefined : parseEuros(text);
}

/** Field text of an amount; a prefilled 0 stays empty so the user is not asked to delete it. */
function textOf(cents: Cents | undefined, keepZero: boolean): string {
  if (cents === undefined || (cents === 0 && !keepZero)) return '';
  return formatEuros(cents);
}

import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { parseEuros } from '../budgets/parse-euros';
import { Goal } from '../data/model';
import { MoneyPipe } from '../data/money.pipe';
import { isValidDueDate } from '../data/recurrence';
import { Store } from '../data/store';
import { Game } from '../game/game';
import {
  isCompleted,
  isOverdue,
  monthlyCents,
  progressPercent,
  remainingCents,
  savedCents,
} from '../game/goals';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { DatePicker } from '../ui/date-picker';
import { EmptyState } from '../ui/empty-state';
import { ProgressBar } from '../ui/progress-bar';
import { Tag } from '../ui/tag';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field } from '../ui/field';
import { PageHeader } from '../ui/page-header';

@Component({
  selector: 'app-goals-view',
  imports: [
    PageHeader,
    Card,
    Field,
    Button,
    DatePicker,
    EmptyState,
    MoneyPipe,
    ProgressBar,
    Tag,
    TPipe,
  ],
  styleUrl: './goals-view.css',
  templateUrl: './goals-view.html',
})
export class GoalsView {
  private readonly store = inject(Store);
  private readonly clock = inject(Game);
  private readonly i18n = inject(I18n);

  protected readonly goals = computed(() => this.store.goals());
  protected readonly invalid = signal<string | null>(null);
  private readonly dateField = viewChild(DatePicker);

  protected readonly cards = computed(() => {
    const transfers = this.store.savingsTransfers();
    const today = this.clock.today();
    return this.goals().map((goal) => {
      const saved = savedCents(goal, transfers);
      return {
        goal,
        saved,
        remaining: remainingCents(goal, saved),
        percent: progressPercent(goal, saved),
        completed: isCompleted(goal, saved),
        overdue: isOverdue(goal, saved, today),
        monthly: monthlyCents(goal, saved, today),
      };
    });
  });

  /** Transfers not counting toward any goal, newest first. */
  protected readonly unassigned = computed(() =>
    this.store
      .savingsTransfers()
      .filter((t) => t.goalId === undefined || !this.goals().some((g) => g.id === t.goalId))
      .slice()
      .reverse(),
  );

  protected add(name: string, target: string, date: string, form: HTMLElement): void {
    const cents = parseEuros(target);
    const when = date.trim() === '' ? null : date.trim();
    const bad = cents === null || (when !== null && !isValidDueDate(when));
    if (bad || !this.store.addGoal(name, cents, when)) {
      this.invalid.set('add');
      return;
    }
    this.invalid.set(null);
    form.querySelectorAll('input').forEach((input) => (input.value = ''));
    this.dateField()?.value.set('');
  }

  protected shortDate(isoDate: string): string {
    return this.i18n.formatShortDate(isoDate);
  }

  protected remove(goal: Goal): void {
    this.store.removeGoal(goal.id);
  }

  /** Puts the typed euro amount into `goal` as a new savings transfer dated today. */
  protected deposit(goal: Goal, field: Field): void {
    const cents = parseEuros(field.nativeElement.value);
    if (cents === null || !this.store.addSavingsTransfer(cents, this.clock.today(), goal.id)) {
      this.invalid.set(goal.id);
      return;
    }
    this.invalid.set(null);
    field.reset();
  }

  protected assign(transferId: string, goalId: string): void {
    if (goalId) this.store.assignTransfer(transferId, goalId);
  }
}

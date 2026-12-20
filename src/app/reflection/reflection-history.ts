import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Reflection } from '../data/model';
import { MoneyPipe } from '../data/money.pipe';
import { parseMonthKey } from '../data/month';
import { Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';
import { Tag } from '../ui/tag';
import { ReflectionFlow } from './reflection-flow';
import { moodKey, quizCategories, quizScore } from './reflection-quiz';

/** The finished month reflections, newest first, so progress over the months is visible. */
@Component({
  selector: 'app-reflection-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, List, ListRow, MoneyPipe, Tag, TPipe],
  styleUrl: './reflection-history.css',
  templateUrl: './reflection-history.html',
})
export class ReflectionHistory {
  protected readonly flow = inject(ReflectionFlow);
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);

  protected readonly rows = computed(() =>
    this.flow.history().map((reflection) => ({
      reflection,
      monthLabel: this.monthLabel(reflection),
      moodKey: reflection.mood === undefined ? null : moodKey(reflection.mood),
      quiz: this.quiz(reflection),
    })),
  );

  private monthLabel(reflection: Reflection): string {
    const { year, month } = parseMonthKey(reflection.id);
    return this.i18n.formatMonthYear(year, month);
  }

  /** The quiz result, judged against what the data says now; `null` when nothing was guessed. */
  private quiz(reflection: Reflection): { hits: number; total: number } | null {
    if (!reflection.guesses) return null;
    const spends = quizCategories(
      this.store.categories(),
      this.store.transactions(),
      reflection.id,
    );
    const score = quizScore(reflection.guesses, spends);
    return score.total === 0 ? null : score;
  }
}

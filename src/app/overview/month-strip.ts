import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Store } from '../data/store';
import { ProgressBar } from '../ui/progress-bar';
import { bossLabel } from '../game/bosses';
import { Game } from '../game/game';
import { isCompleted, progressPercent, savedCents } from '../game/goals';
import { closestToDone, questStatuses } from '../game/quests';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';

/**
 * A compact "This month" row for Home: boss HP, the quest closest to done and one goal.
 * Each part links to its view; a part without data turns into a short prompt to start it.
 */
@Component({
  selector: 'app-month-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ProgressBar, RouterLink, TPipe],
  styleUrl: './month-strip.css',
  templateUrl: './month-strip.html',
})
export class MonthStrip {
  private readonly store = inject(Store);
  private readonly clock = inject(Game);
  private readonly i18n = inject(I18n);

  protected readonly boss = computed(() => {
    const boss = this.store.game().boss;
    if (!boss) return null;
    return {
      name: bossLabel(boss.name, (key, params) => this.i18n.t(key, params)),
      hp: boss.hp,
      max: boss.maxHp,
      percent: boss.maxHp > 0 ? Math.round((boss.hp / boss.maxHp) * 100) : 0,
    };
  });

  protected readonly quest = computed(() => {
    const q = closestToDone(questStatuses(this.store.data(), this.clock.today()));
    return q
      ? {
          id: q.id,
          current: q.current,
          target: q.target,
          percent: Math.floor((q.current / q.target) * 100),
        }
      : null;
  });

  /** The unfinished goal furthest along; when all are done, the first one. */
  protected readonly goal = computed(() => {
    const transfers = this.store.savingsTransfers();
    const cards = this.store.goals().map((goal) => {
      const saved = savedCents(goal, transfers);
      return {
        name: goal.name,
        percent: progressPercent(goal, saved),
        completed: isCompleted(goal, saved),
      };
    });
    const open = cards.filter((c) => !c.completed).sort((a, b) => b.percent - a.percent);
    return open[0] ?? cards[0] ?? null;
  });
}

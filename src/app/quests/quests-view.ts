import { Component, computed, inject } from '@angular/core';
import { TPipe } from '../i18n/t.pipe';
import { Store } from '../data/store';
import { badgeStatuses } from '../game/badges';
import { Game } from '../game/game';
import { questStatuses } from '../game/quests';
import { keptDays, weekIndicator } from '../game/streak';
import { levelProgress } from '../game/xp';
import { EmptyState } from '../ui/empty-state';
import { HeaderEvents } from '../header-events';
import { Icon } from '../ui/icon';

@Component({
  selector: 'app-quests-view',
  imports: [Icon, EmptyState, TPipe],
  styleUrl: './quests-view.css',
  templateUrl: './quests-view.html',
})
export class QuestsView {
  private readonly store = inject(Store);
  protected readonly headerEvents = inject(HeaderEvents);
  protected readonly hasTransactions = computed(() => this.store.transactions().length > 0);
  private readonly clock = inject(Game);

  protected readonly game = this.store.game;
  protected readonly level = computed(() => levelProgress(this.game().xp));
  protected readonly week = computed(() =>
    weekIndicator(keptDays(this.store.data(), this.clock.today()), this.clock.today()),
  );
  protected readonly quests = computed(() =>
    questStatuses(this.store.data(), this.clock.today()).map((q) => ({
      ...q,
      percent: Math.floor((q.current / q.target) * 100),
    })),
  );
  protected readonly sections = computed(() => {
    const all = this.quests();
    return [
      { id: 'weekly', quests: all.filter((q) => q.period === 'weekly') },
      { id: 'monthly', quests: all.filter((q) => q.period === 'monthly') },
      { id: 'once', quests: all.filter((q) => q.period === 'once') },
    ];
  });
  protected readonly badges = computed(() => badgeStatuses(this.store.data(), this.clock.today()));
}

import { Component, computed, inject } from '@angular/core';
import { TPipe } from '../i18n/t.pipe';
import { Store } from '../data/store';
import { badgeStatuses } from '../game/badges';
import { Game } from '../game/game';
import { questStatuses } from '../game/quests';
import { loggedDays, weekIndicator } from '../game/streak';
import { levelProgress } from '../game/xp';

@Component({
  selector: 'app-quests-view',
  imports: [TPipe],
  styleUrl: './quests-view.css',
  templateUrl: './quests-view.html',
})
export class QuestsView {
  private readonly store = inject(Store);
  private readonly clock = inject(Game);

  protected readonly game = this.store.game;
  protected readonly level = computed(() => levelProgress(this.game().xp));
  protected readonly week = computed(() =>
    weekIndicator(loggedDays(this.store.transactions()), this.clock.today()),
  );
  protected readonly quests = computed(() =>
    questStatuses(this.store.data(), this.clock.today()).map((q) => ({
      ...q,
      percent: Math.floor((q.current / q.target) * 100),
    })),
  );
  protected readonly badges = computed(() => badgeStatuses(this.store.data(), this.clock.today()));
}

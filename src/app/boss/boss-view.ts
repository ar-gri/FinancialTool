import { Component, computed, inject } from '@angular/core';
import { Store } from '../data/store';
import { damageEvents, daysLeftInMonth } from '../game/boss';
import { Game } from '../game/game';

const SOURCE_LABEL = { saved: 'Under budget', transfer: 'Moved to savings' } as const;

@Component({
  selector: 'app-boss-view',
  styleUrl: './boss-view.css',
  templateUrl: './boss-view.html',
})
export class BossView {
  private readonly store = inject(Store);
  private readonly clock = inject(Game);

  protected readonly boss = computed(() => this.store.game().boss);
  protected readonly defeated = computed(() => this.boss()?.defeated === true);
  protected readonly hpPercent = computed(() => {
    const boss = this.boss();
    return boss && boss.maxHp > 0 ? Math.round((boss.hp / boss.maxHp) * 100) : 0;
  });
  protected readonly daysLeft = computed(() => daysLeftInMonth(this.clock.today()));
  /** Newest first. */
  protected readonly log = computed(() => {
    const boss = this.boss();
    if (!boss) return [];
    return damageEvents(this.store.data(), boss.month, this.clock.today())
      .map((e) => ({ ...e, label: SOURCE_LABEL[e.source] }))
      .reverse();
  });
}

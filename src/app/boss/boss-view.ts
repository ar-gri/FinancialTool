import { Component, computed, inject, signal } from '@angular/core';
import { parseEuros } from '../budgets/parse-euros';
import { Store } from '../data/store';
import { damageEvents, daysLeftInMonth } from '../game/boss';
import { Game } from '../game/game';
import { EmptyState } from '../ui/empty-state';

const SOURCE_LABEL = { saved: 'Under budget', transfer: 'Moved to savings' } as const;

@Component({
  selector: 'app-boss-view',
  imports: [EmptyState],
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
  /** Earlier bosses, newest first. */
  protected readonly past = computed(() => [...(this.store.game().pastBosses ?? [])].reverse());
  protected readonly invalid = signal(false);

  /** Moves the typed euro amount (at least 1 €, the smallest damage) to savings; invalid input changes nothing and marks the field. */
  protected strike(text: string, field: HTMLInputElement): void {
    const cents = parseEuros(text);
    if (
      cents === null ||
      cents < 100 ||
      !this.store.addSavingsTransfer(cents, this.clock.today())
    ) {
      this.invalid.set(true);
      return;
    }
    this.invalid.set(false);
    field.value = '';
  }

  /** Newest first. */
  protected readonly log = computed(() => {
    const boss = this.boss();
    if (!boss) return [];
    return damageEvents(this.store.data(), boss.month, this.clock.today())
      .map((e) => ({ ...e, label: SOURCE_LABEL[e.source] }))
      .reverse();
  });
}

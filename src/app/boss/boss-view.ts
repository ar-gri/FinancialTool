import { Component, computed, inject, signal } from '@angular/core';
import { parseEuros } from '../budgets/parse-euros';
import { TPipe } from '../i18n/t.pipe';
import { I18n } from '../i18n/i18n';
import { Store } from '../data/store';
import { BOSS_NAME, damageEvents, daysLeftInMonth } from '../game/boss';
import { Game } from '../game/game';
import { EmptyState } from '../ui/empty-state';
import { Icon } from '../ui/icon';

const SOURCE_LABEL = { saved: 'boss.damageSaved', transfer: 'boss.damageTransfer' } as const;

@Component({
  selector: 'app-boss-view',
  imports: [Icon, EmptyState, TPipe],
  styleUrl: './boss-view.css',
  templateUrl: './boss-view.html',
})
export class BossView {
  private readonly store = inject(Store);
  private readonly clock = inject(Game);
  private readonly i18n = inject(I18n);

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

  /** The default boss is translated; a stored custom name is shown as it is. */
  protected bossName(name: string): string {
    return name === BOSS_NAME ? this.i18n.t('boss.name') : name;
  }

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
      .map((e) => ({ ...e, labelKey: SOURCE_LABEL[e.source] }))
      .reverse();
  });
}

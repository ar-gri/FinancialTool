import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { MoneyPipe } from '../data/money.pipe';
import { TPipe } from '../i18n/t.pipe';
import { I18n } from '../i18n/i18n';
import { TextKey } from '../i18n/en';
import { Store } from '../data/store';
import {
  bossStanding,
  budgetKept,
  daysLeftInMonth,
  isWounded,
  leadCents,
  settleDate,
} from '../game/boss';
import { BOSSES, bossDef, bossLabel, bossTextKey } from '../game/bosses';
import { Game } from '../game/game';
import { WARDROBE_ITEMS } from '../game/items';
import { EmptyState } from '../ui/empty-state';
import { ProgressBar } from '../ui/progress-bar';
import { Card } from '../ui/card';
import { tapHaptic } from '../ui/haptics';
import { BossArt } from './boss-art';

/** How long the hit animation and the damage number stay. */
export const HIT_DURATION_MS = 900;

/** A drop of boss HP that is shown right now; `seq` restarts the animation on back-to-back hits. */
interface Hit {
  damage: number;
  seq: number;
}

@Component({
  selector: 'app-boss-view',
  imports: [Card, BossArt, EmptyState, ProgressBar, TPipe],
  styleUrl: './boss-view.css',
  templateUrl: './boss-view.html',
})
export class BossView {
  private readonly store = inject(Store);
  private readonly clock = inject(Game);
  private readonly i18n = inject(I18n);
  private readonly moneyPipe = new MoneyPipe();

  protected readonly boss = computed(() => this.store.game().boss);
  protected readonly hpPercent = computed(() => {
    const boss = this.boss();
    return boss && boss.maxHp > 0 ? Math.round((boss.hp / boss.maxHp) * 100) : 0;
  });
  protected readonly daysLeft = computed(() => daysLeftInMonth(this.clock.today()));
  /** Earlier bosses, newest first. */
  protected readonly past = computed(() => [...(this.store.game().pastBosses ?? [])].reverse());

  protected readonly wounded = computed(() => {
    const boss = this.boss();
    return !!boss && isWounded(boss.hp, boss.maxHp);
  });

  /** The HP drop that plays now; `null` when idle. */
  protected readonly hit = signal<Hit | null>(null);
  private hitSeq = 0;
  private hitTimer: ReturnType<typeof setTimeout> | undefined;
  /** Month and HP of the last run; `null` before the first run, which must not play a hit. */
  private previous: { month: string; hp: number } | null = null;

  constructor() {
    effect(() => {
      const boss = this.boss();
      untracked(() => {
        const before = this.previous;
        this.previous = boss ? { month: boss.month, hp: boss.hp } : null;
        if (!boss || !before || before.month !== boss.month || boss.hp >= before.hp) return;
        this.showHit(before.hp - boss.hp);
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.hitTimer));
  }

  private showHit(damage: number): void {
    clearTimeout(this.hitTimer);
    this.hit.set({ damage, seq: ++this.hitSeq });
    tapHaptic();
    this.hitTimer = setTimeout(() => this.hit.set(null), HIT_DURATION_MS);
  }

  /**
   * The known bosses the player has not met yet, shown as silhouettes. The boss of the fight
   * counts as met; a custom stored name matches none of them.
   */
  protected readonly unmet = computed(() => {
    const game = this.store.game();
    const names = [
      ...(game.pastBosses ?? []).map((p) => p.name),
      ...(game.boss ? [game.boss.name] : []),
    ];
    const met = new Set(names.map((name) => bossDef(name)?.id));
    return BOSSES.filter((b) => !met.has(b.id)).map((b) => b.id);
  });

  /** The boss of a finished month that waits for late bank bookings. */
  protected readonly evaluating = computed(() => {
    const boss = this.boss();
    return !!boss && boss.month < this.clock.today().slice(0, 7);
  });
  protected readonly settleOn = computed(() => {
    const boss = this.boss();
    return boss ? settleDate(boss.month) : '';
  });
  protected readonly standing = computed(() => {
    const boss = this.boss();
    return boss ? bossStanding(this.store.data(), boss.month) : { limitCents: 0, spentCents: 0 };
  });
  /** Spend is within the limits, so the month can still be won. */
  protected readonly canWin = computed(() => budgetKept(this.standing()));
  private readonly lead = computed(() => {
    const boss = this.boss();
    return boss ? leadCents(this.standing(), boss.month, this.clock.today()) : 0;
  });

  protected readonly leadText = computed(() => {
    const lead = this.lead();
    if (lead === 0) return this.i18n.t('boss.onPlan');
    return this.i18n.t(lead > 0 ? 'boss.ahead' : 'boss.behind', {
      amount: this.money(Math.abs(lead)),
    });
  });

  protected readonly outlookText = computed(() => {
    if (!this.canWin()) return this.i18n.t('boss.willEscape');
    const lead = this.lead();
    if (lead < 0 && !this.evaluating()) {
      return this.i18n.t('boss.catchUp', { amount: this.money(-lead) });
    }
    return this.evaluating() ? '' : this.i18n.t('boss.onTrack');
  });

  protected money(cents: number): string {
    return this.moneyPipe.transform(cents);
  }

  /** A known boss is translated; a stored custom name is shown as it is. */
  protected bossName(name: string): string {
    return bossLabel(name, (key, params) => this.i18n.t(key, params));
  }

  /** Description of a known boss; empty for a custom name. */
  protected bossDesc(name: string): string {
    return this.bossText(name, 'desc');
  }

  /** Taunt of a known boss; empty for a custom name. */
  protected bossTaunt(name: string): string {
    return this.bossText(name, 'taunt');
  }

  private bossText(name: string, part: 'desc' | 'taunt'): string {
    const key = bossTextKey(name);
    return key ? this.i18n.t(`${key}.${part}` as TextKey) : '';
  }

  /** The translated item name; an unknown id is shown as it is. */
  protected itemName(id: string): string {
    return WARDROBE_ITEMS.some((i) => i.id === id) ? this.i18n.t(`item.${id}.name` as TextKey) : id;
  }
}

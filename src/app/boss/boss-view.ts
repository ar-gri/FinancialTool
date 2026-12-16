import { Component, computed, inject } from '@angular/core';
import { MoneyPipe } from '../data/money.pipe';
import { TPipe } from '../i18n/t.pipe';
import { I18n } from '../i18n/i18n';
import { TextKey } from '../i18n/en';
import { Store } from '../data/store';
import {
  BOSS_NAME,
  bossStanding,
  budgetKept,
  daysLeftInMonth,
  leadCents,
  settleDate,
} from '../game/boss';
import { Game } from '../game/game';
import { WARDROBE_ITEMS } from '../game/items';
import { EmptyState } from '../ui/empty-state';
import { Icon } from '../ui/icon';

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
  private readonly moneyPipe = new MoneyPipe();

  protected readonly boss = computed(() => this.store.game().boss);
  protected readonly hpPercent = computed(() => {
    const boss = this.boss();
    return boss && boss.maxHp > 0 ? Math.round((boss.hp / boss.maxHp) * 100) : 0;
  });
  protected readonly daysLeft = computed(() => daysLeftInMonth(this.clock.today()));
  /** Earlier bosses, newest first. */
  protected readonly past = computed(() => [...(this.store.game().pastBosses ?? [])].reverse());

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

  /** The default boss is translated; a stored custom name is shown as it is. */
  protected bossName(name: string): string {
    return name === BOSS_NAME ? this.i18n.t('boss.name') : name;
  }

  /** The translated item name; an unknown id is shown as it is. */
  protected itemName(id: string): string {
    return WARDROBE_ITEMS.some((i) => i.id === id) ? this.i18n.t(`item.${id}.name` as TextKey) : id;
  }
}

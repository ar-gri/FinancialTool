import { effect, inject, Injectable, InjectionToken, untracked } from '@angular/core';
import { Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { TextKey } from '../i18n/en';
import { Celebration, GameEvents } from '../mascot/game-events';
import { englishTranslate, Translate } from '../i18n/translate';
import { bossLabel } from './bosses';
import { isoDay } from './days';
import { WARDROBE_ITEMS } from './items';
import { GameEvent, reconcileGame } from './reconcile';

/** The clock; tests replace it. */
export const NOW = new InjectionToken<() => Date>('NOW', {
  providedIn: 'root',
  factory: () => () => new Date(),
});

/** One bubble line for a game event; known quest, badge and item ids use the dictionary. */
export function describeEvent(event: GameEvent, t: Translate = englishTranslate): string {
  switch (event.kind) {
    case 'level-up':
      return t('game.levelUp', { level: event.level });
    case 'quest':
      return t('game.quest', {
        name: t(`quest.${event.id}.name` as TextKey),
        xp: event.rewardXp,
      });
    case 'badge':
      return t('game.badge', { name: t(`badge.${event.id}.name` as TextKey) });
    case 'month-kept':
      return t('game.monthKept', { xp: event.xp });
    case 'item-unlocked':
      return t('game.itemUnlocked', { item: t(`item.${event.id}.name` as TextKey) });
    case 'boss-bonus':
      return t('game.bossBonus', { xp: event.xp });
    case 'boss-escaped':
      return t('game.bossEscaped', { name: bossLabel(event.name, t) });
    case 'boss-defeated': {
      const known = WARDROBE_ITEMS.some((i) => i.id === event.rewardItem);
      return t('game.bossDefeated', {
        name: bossLabel(event.name, t),
        item: known ? t(`item.${event.rewardItem}.name` as TextKey) : event.rewardItem,
      });
    }
  }
}

/** The full-screen celebration for a big event; `null` for the ones that stay a bubble line. */
export function celebrationFor(
  event: GameEvent,
  t: Translate = englishTranslate,
): Celebration | null {
  switch (event.kind) {
    case 'level-up':
      return { kind: 'level-up', badge: String(event.level) };
    case 'quest':
      return {
        kind: 'quest',
        badge: `+${event.rewardXp} XP`,
        detail: t(`quest.${event.id}.name` as TextKey),
      };
    case 'boss-defeated':
      return {
        kind: 'boss-defeated',
        badge: '勝',
        detail: bossLabel(event.name, t),
        rewardItem: event.rewardItem,
      };
    case 'boss-escaped':
      return { kind: 'boss-escaped', badge: '逃', detail: bossLabel(event.name, t) };
    case 'item-unlocked':
      return {
        kind: 'item',
        badge: '★',
        detail: t(`item.${event.id}.name` as TextKey),
        rewardItem: event.id,
      };
    default:
      return null;
  }
}

/**
 * Keeps the game state in the store current and tells the mascot what happened.
 * Inject it once at startup so its effect runs.
 */
@Injectable({ providedIn: 'root' })
export class Game {
  private readonly store = inject(Store);
  private readonly now = inject(NOW);
  private readonly gameEvents = inject(GameEvents);
  private readonly i18n = inject(I18n);
  /** XP at the end of the last run; `null` before the first run, which must not announce XP. */
  private lastXp: number | null = null;
  /** Level at the end of the last run; `null` before the first run. */
  private lastLevel: number | null = null;

  /** Today as `YYYY-MM-DD`; read fresh so a new day shows once anything changes. */
  today(): string {
    return isoDay(this.now());
  }

  constructor() {
    effect(() => {
      const data = this.store.data();
      untracked(() => {
        const { game, events } = reconcileGame(data, this.today());
        const t: Translate = (key, params) => this.i18n.t(key, params);
        const lines: string[] = [];
        const celebrations: Celebration[] = [];
        if (this.lastXp !== null && data.game.xp > this.lastXp) {
          lines.push(t('game.xp', { xp: data.game.xp - this.lastXp }));
        }
        // The store already raises the level with expense XP, so level-ups are detected here
        // against the previous run instead of from the reconcile events.
        const all: GameEvent[] = [...events.filter((e) => e.kind !== 'level-up')];
        if (this.lastLevel !== null && game.level > this.lastLevel) {
          all.push({ kind: 'level-up', level: game.level });
        }
        for (const e of all) {
          lines.push(describeEvent(e, t));
          const celebration = celebrationFor(e, t);
          if (celebration) celebrations.push(celebration);
        }
        this.lastXp = game.xp;
        this.lastLevel = game.level;
        if (game !== data.game) this.store.update((d) => ({ ...d, game }));
        if (lines.length > 0) this.gameEvents.emit('game-update', lines.join(' '));
        this.gameEvents.celebrate(celebrations);
      });
    });
  }
}

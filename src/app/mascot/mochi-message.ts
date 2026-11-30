import { MoneyPipe } from '../data/money.pipe';
import { StoreData } from '../data/model';
import { monthKeyOf } from '../data/month';
import { budgetStatus, categorySpend, monthTotal, totalBudget } from '../data/selectors';
import { en, TextKey } from '../i18n/en';
import { Translate } from '../game/items';
import { GameEvent } from './game-events';
import { MochiMood } from './mochi';

export interface MochiMessage {
  text: string;
  mood: MochiMood;
}

const money = new MoneyPipe();

/** English output, used when no translate function is passed. */
export const englishTranslate: Translate = (key, params) =>
  en[key].replace(/\{(\w+)\}/g, (match, name: string) => String(params?.[name] ?? match));

const FIXED = ['recurring', 'import', 'annual', 'boss-battle'];

function plural(n: number, one: TextKey, many: TextKey, t: Translate): string {
  return t(n === 1 ? one : many, { count: n });
}

function daysLeftInMonth(today: Date): number {
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  return last - today.getDate();
}

/**
 * The speech bubble text for a view, computed from the stored data.
 * `path` is the first route segment; `selectedMonth` is the month the month views show.
 */
export function mochiMessage(
  path: string | undefined,
  data: StoreData,
  selectedMonth: string,
  today: Date,
  t: Translate = englishTranslate,
): MochiMessage {
  if (path && FIXED.includes(path)) {
    return { text: t(`mochi.${path}` as TextKey), mood: 'happy' };
  }

  switch (path) {
    case 'overview': {
      const budget = totalBudget(data.categories);
      if (budget <= 0) return { text: t('mochi.setLimits'), mood: 'neutral' };
      const remaining = budget - monthTotal(data.transactions, monthKeyOf(today));
      if (remaining < 0) {
        return {
          text: t('mochi.overBudget', { amount: money.transform(-remaining) }),
          mood: 'worried',
        };
      }
      const days = plural(daysLeftInMonth(today), 'mochi.dayCount', 'mochi.daysCount', t);
      return { text: t('mochi.left', { amount: money.transform(remaining), days }), mood: 'happy' };
    }
    case 'categories': {
      const spends = categorySpend(data.categories, data.transactions, selectedMonth);
      const top = spends.reduce(
        (best, s) => (s.spentCents > (best?.spentCents ?? 0) ? s : best),
        null as (typeof spends)[number] | null,
      );
      if (!top) return { text: t('mochi.nothingLogged'), mood: 'neutral' };
      return {
        text: t('mochi.mostSpent', {
          name: top.category.name,
          amount: money.transform(top.spentCents),
        }),
        mood: 'happy',
      };
    }
    case 'budgets': {
      const spends = categorySpend(data.categories, data.transactions, selectedMonth);
      const statuses = spends.map((s) => budgetStatus(s.spentCents, s.category.monthlyLimitCents));
      const over = statuses.filter((s) => s.kind === 'over').length;
      const almost = statuses.filter((s) => s.kind === 'almost').length;
      if (over > 0) {
        return {
          text: plural(over, 'mochi.overLimitOne', 'mochi.overLimitMany', t),
          mood: 'worried',
        };
      }
      if (almost > 0) {
        return {
          text: plural(almost, 'mochi.almostOne', 'mochi.almostMany', t),
          mood: 'neutral',
        };
      }
      if (statuses.every((s) => s.kind === 'none')) {
        return { text: t('mochi.giveLimit'), mood: 'neutral' };
      }
      return { text: t('mochi.onTrack'), mood: 'happy' };
    }
    case 'wardrobe':
      return {
        text: plural(data.game.ownedItems.length, 'mochi.ownedOne', 'mochi.ownedMany', t),
        mood: 'happy',
      };
    default:
      return { text: t('mochi.default'), mood: 'happy' };
  }
}

const CHEER_KEYS = ['mochi.cheer0', 'mochi.cheer1', 'mochi.cheer2'] as const;

/** The bubble text shown for a short time after a game event. */
export function cheerMessage(event: GameEvent, t: Translate = englishTranslate): MochiMessage {
  return { text: event.text ?? t(CHEER_KEYS[event.seq % CHEER_KEYS.length]), mood: 'happy' };
}

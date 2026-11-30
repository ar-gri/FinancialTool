import { MoneyPipe } from '../data/money.pipe';
import { StoreData } from '../data/model';
import { monthKeyOf } from '../data/month';
import { budgetStatus, categorySpend, monthTotal, totalBudget } from '../data/selectors';
import { GameEvent } from './game-events';
import { MochiMood } from './mochi';

export interface MochiMessage {
  text: string;
  mood: MochiMood;
}

const money = new MoneyPipe();

const FIXED: Record<string, string> = {
  recurring: 'Recurring bills will show up here.',
  import: 'Bring in a bank export and I will sort it.',
  annual: 'A whole year in one picture.',
  'boss-battle': 'Stay under budget to beat the boss!',
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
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
): MochiMessage {
  const fixed = path ? FIXED[path] : undefined;
  if (fixed) return { text: fixed, mood: 'happy' };

  switch (path) {
    case 'overview': {
      const budget = totalBudget(data.categories);
      if (budget <= 0)
        return { text: 'Set limits on Budgets to see what is left.', mood: 'neutral' };
      const remaining = budget - monthTotal(data.transactions, monthKeyOf(today));
      if (remaining < 0) {
        return { text: `${money.transform(-remaining)} over budget this month.`, mood: 'worried' };
      }
      const days = plural(daysLeftInMonth(today), 'day', 'days');
      return { text: `${money.transform(remaining)} left, ${days} to go.`, mood: 'happy' };
    }
    case 'categories': {
      const spends = categorySpend(data.categories, data.transactions, selectedMonth);
      const top = spends.reduce(
        (best, s) => (s.spentCents > (best?.spentCents ?? 0) ? s : best),
        null as (typeof spends)[number] | null,
      );
      if (!top) return { text: 'Nothing logged this month yet.', mood: 'neutral' };
      return {
        text: `Most spent on ${top.category.name}: ${money.transform(top.spentCents)}.`,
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
          text: `${plural(over, 'category is', 'categories are')} over the limit.`,
          mood: 'worried',
        };
      }
      if (almost > 0) {
        return {
          text: `${plural(almost, 'category is', 'categories are')} almost full.`,
          mood: 'neutral',
        };
      }
      if (statuses.every((s) => s.kind === 'none')) {
        return { text: 'Give a category a limit to start.', mood: 'neutral' };
      }
      return { text: 'All limits are on track.', mood: 'happy' };
    }
    case 'wardrobe':
      return {
        text: `You own ${plural(data.game.ownedItems.length, 'item', 'items')}.`,
        mood: 'happy',
      };
    default:
      return { text: 'Hi, I am Mochi!', mood: 'happy' };
  }
}

const CHEERS = ['Nice, logged!', 'Every entry counts!', 'Kakeibo master in the making!'];

/** The bubble text shown for a short time after a game event. */
export function cheerMessage(event: GameEvent): MochiMessage {
  return { text: event.text ?? CHEERS[event.seq % CHEERS.length], mood: 'happy' };
}

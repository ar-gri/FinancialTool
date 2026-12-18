import { partsOf, touchesCategory } from '../data/split';
import { IsoDate, StoreData, Transaction } from '../data/model';
import { addMonths } from '../data/month';
import { limitInMonth } from '../data/selectors';
import { addDays, daysInMonthOf, weekdayIndex } from './days';
import { keptDays, longestStreak } from './streak';
import { countedCategories } from './boss';

export interface QuestProgress {
  current: number;
  target: number;
}

/** How a quest renews; a quest without a period is a one-time, long-term quest. */
export type QuestPeriod = 'once' | 'weekly' | 'monthly';

export interface QuestDefinition {
  id: string;
  period?: QuestPeriod;
  name: string;
  description: string;
  rewardXp: number;
  progress(data: StoreData, today: IsoDate): QuestProgress;
}

export interface QuestStatus extends QuestDefinition, QuestProgress {
  done: boolean;
}

const sumInMonth = (transactions: readonly Transaction[], categoryId: string, month: string) =>
  transactions
    .filter((t) => t.date.startsWith(month))
    .flatMap((t) => partsOf(t))
    .filter((p) => p.categoryId === categoryId)
    .reduce((sum, p) => sum + p.amountCents, 0);

function diningProgress(data: StoreData, today: IsoDate): QuestProgress {
  const dining = data.categories.find((c) => c.name.trim().toLowerCase() === 'dining');
  const month = today.slice(0, 7);
  const limit = dining ? limitInMonth(dining, month) : null;
  if (!dining || !limit) return { current: 0, target: 1 };

  const target = daysInMonthOf(today);
  const previous = addMonths(month, -1);
  const previousLimit = limitInMonth(dining, previous);
  const keptLastMonth =
    !!previousLimit &&
    sumInMonth(data.transactions, dining.id, previous) <= previousLimit &&
    data.transactions.some((t) => touchesCategory(t, dining.id) && t.date.startsWith(previous));
  if (keptLastMonth) return { current: target, target };

  const under = sumInMonth(data.transactions, dining.id, month) <= limit;
  return { current: under ? Number(today.slice(8)) : 0, target };
}

/** Bank bookings often arrive this many days late, so a weekend is judged only after that. */
const BOOKING_DELAY_DAYS = 3;

/**
 * Nothing spent in the variable budgets on the latest Saturday and Sunday. A day counts once the
 * late bank bookings could have arrived. Fixed costs and recurring bookings do not count as
 * spending, since the user does not decide them on the day.
 */
function noSpendWeekendProgress(data: StoreData, today: IsoDate): QuestProgress {
  const saturday = addDays(today, -((weekdayIndex(today) + 2) % 7));
  const weekend = [saturday, addDays(saturday, 1)];
  const spent = data.transactions.some(
    (t) =>
      weekend.includes(t.date) &&
      t.source !== 'recurring' &&
      partsOf(t).some((p) =>
        countedCategories(data.categories, t.date.slice(0, 7)).has(p.categoryId),
      ),
  );
  const started = data.transactions.some((t) => t.date < saturday);
  if (spent || !started) return { current: 0, target: 2 };
  return {
    current: weekend.filter((d) => d <= addDays(today, -BOOKING_DELAY_DAYS)).length,
    target: 2,
  };
}

export const QUESTS: readonly QuestDefinition[] = [
  {
    id: 'log-5-days',
    name: 'Five in a row',
    description: 'Stay within the daily pace on 5 days in a row.',
    rewardXp: 50,
    progress: (data, today) => ({
      current: Math.min(5, longestStreak(keptDays(data, today))),
      target: 5,
    }),
  },
  {
    id: 'dining-limit',
    name: 'Dining under control',
    description: 'Stay under the Dining limit until the month ends.',
    rewardXp: 100,
    progress: diningProgress,
  },
  {
    id: 'no-spend-weekend',
    name: 'No-spend weekend',
    description: 'Spend nothing on a whole Saturday and Sunday.',
    rewardXp: 75,
    progress: noSpendWeekendProgress,
  },
];

/** Every quest with its progress; a quest completed earlier stays done at full progress. */
export function questStatuses(data: StoreData, today: IsoDate): QuestStatus[] {
  return QUESTS.map((quest) => {
    const progress = quest.progress(data, today);
    const was = data.game.completedQuests.includes(quest.id);
    const done = was || progress.current >= progress.target;
    return {
      ...quest,
      target: progress.target,
      current: was ? progress.target : progress.current,
      done,
    };
  });
}

/** Display order of the period sections in the quests view. */
export const QUEST_PERIODS: readonly QuestPeriod[] = ['weekly', 'monthly', 'once'];

export interface QuestSection<T extends QuestStatus = QuestStatus> {
  period: QuestPeriod;
  /** Open quests, nearest to done first. */
  open: T[];
  /** Completed quests, shown collapsed. */
  done: T[];
}

const fraction = (q: QuestProgress) => (q.target > 0 ? q.current / q.target : 0);

/** Groups quests by period, open ones sorted by progress (highest first), done ones apart. */
export function questSections<T extends QuestStatus>(quests: readonly T[]): QuestSection<T>[] {
  return QUEST_PERIODS.map((period) => {
    const inPeriod = quests.filter((q) => (q.period ?? 'once') === period);
    return {
      period,
      open: inPeriod.filter((q) => !q.done).sort((a, b) => fraction(b) - fraction(a)),
      done: inPeriod.filter((q) => q.done),
    };
  }).filter((s) => s.open.length + s.done.length > 0);
}

/** The open quest closest to done, if it has any progress at all. */
export function closestToDone<T extends QuestStatus>(quests: readonly T[]): T | null {
  const open = quests.filter((q) => !q.done);
  const best = open.reduce<T | null>((a, b) => (a && fraction(a) >= fraction(b) ? a : b), null);
  return best && best.current > 0 ? best : null;
}

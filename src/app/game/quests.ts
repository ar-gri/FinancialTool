import { partsOf, touchesCategory } from '../data/split';
import { IsoDate, StoreData, Transaction } from '../data/model';
import { addMonths } from '../data/month';
import { limitInMonth } from '../data/selectors';
import { addDays, daysInMonthOf, weekdayIndex } from './days';
import { loggedDays, longestStreak } from './streak';

export interface QuestProgress {
  current: number;
  target: number;
}

export interface QuestDefinition {
  id: string;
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

function noSpendWeekendProgress(data: StoreData, today: IsoDate): QuestProgress {
  const saturday = addDays(today, -((weekdayIndex(today) + 2) % 7));
  const weekend = [saturday, addDays(saturday, 1)];
  const days = loggedDays(data.transactions);
  const spent = weekend.some((d) => days.has(d));
  const started = data.transactions.some((t) => t.date < saturday);
  if (spent || !started) return { current: 0, target: 2 };
  return { current: weekend.filter((d) => d < today).length, target: 2 };
}

export const QUESTS: readonly QuestDefinition[] = [
  {
    id: 'log-5-days',
    name: 'Five in a row',
    description: 'Log an expense on 5 days in a row.',
    rewardXp: 50,
    progress: (data) => ({
      current: Math.min(5, longestStreak(loggedDays(data.transactions))),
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
  {
    id: 'categorize-imports',
    name: 'Tidy imports',
    description: 'Categorize 5 imported items.',
    rewardXp: 60,
    progress: (data) => ({
      current: Math.min(5, data.transactions.filter((t) => t.source === 'import').length),
      target: 5,
    }),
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

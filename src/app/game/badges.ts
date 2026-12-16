import { Cents, IsoDate, MonthKey, StoreData } from '../data/model';
import { addMonths } from '../data/month';
import { keptDays, longestStreak } from './streak';
import { bossStanding } from './boss';
import { levelForXp } from './xp';

export interface BadgeDefinition {
  id: string;
  name: string;
  description: string;
  icon: string;
  unlocked(data: StoreData, today: IsoDate): boolean;
}

export interface BadgeStatus extends BadgeDefinition {
  isUnlocked: boolean;
}

/**
 * Variable limits minus variable spend for each month from the first expense up to the month
 * before today; the same definition of a kept month as the monthly result. Months without a
 * variable limit are left out.
 */
export function completedMonthSavings(
  data: StoreData,
  today: IsoDate,
): { month: MonthKey; savedCents: Cents; hasExpenses: boolean }[] {
  const dates = data.transactions.map((t) => t.date).sort();
  if (dates.length === 0) return [];
  const result = [];
  const current = today.slice(0, 7);
  for (let month = dates[0].slice(0, 7); month < current; month = addMonths(month, 1)) {
    // The limits that applied in that month; months without any have nothing to save against.
    const outcome = bossStanding(data, month);
    if (outcome.limitCents <= 0) continue;
    result.push({
      month,
      savedCents: outcome.limitCents - outcome.spentCents,
      hasExpenses: data.transactions.some((t) => t.date.startsWith(month)),
    });
  }
  return result;
}

const TRIP_CATEGORY = /travel|trip|holiday/i;

export const BADGES: readonly BadgeDefinition[] = [
  {
    id: 'first-log',
    name: 'First log',
    description: 'Log your first expense.',
    icon: 'flag',
    unlocked: (data) => data.transactions.length > 0,
  },
  {
    id: 'streak-7',
    name: '7-day streak',
    description: 'Stay within the daily pace on 7 days in a row.',
    icon: 'flame',
    unlocked: (data, today) => longestStreak(keptDays(data, today)) >= 7,
  },
  {
    id: 'saved-100',
    name: '100 € saved',
    description: 'Stay 100 € below your variable budgets over finished months.',
    icon: 'piggy',
    unlocked: (data, today) =>
      completedMonthSavings(data, today)
        .filter((m) => m.hasExpenses)
        .reduce((sum, m) => sum + Math.max(0, m.savedCents), 0) >= 10000,
  },
  {
    id: 'budget-keeper',
    name: 'Budget keeper',
    description: 'Finish a month within your variable budgets.',
    icon: 'shield',
    unlocked: (data, today) =>
      completedMonthSavings(data, today).some((m) => m.hasExpenses && m.savedCents >= 0),
  },
  {
    id: 'trip-ready',
    name: 'Trip ready',
    description: 'Set a monthly limit for a Travel category.',
    icon: 'plane',
    unlocked: (data) =>
      data.categories.some((c) => TRIP_CATEGORY.test(c.name) && (c.monthlyLimitCents ?? 0) > 0),
  },
  {
    id: 'level-10',
    name: 'Level 10',
    description: 'Reach level 10.',
    icon: 'trophy',
    unlocked: (data) => levelForXp(data.game.xp) >= 10,
  },
];

export function badgeStatuses(data: StoreData, today: IsoDate): BadgeStatus[] {
  return BADGES.map((badge) => ({
    ...badge,
    isUnlocked: data.game.badges.includes(badge.id) || badge.unlocked(data, today),
  }));
}

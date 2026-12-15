import { Cents, IsoDate, MonthKey, StoreData } from '../data/model';
import { totalBudget } from '../data/selectors';
import { addDays, daysInMonthOf } from './days';

export const BOSS_NAME = 'Waste Oni';

/** Share of the monthly budget (in euros) that becomes the boss's HP. */
const HP_BUDGET_DIVISOR = 4;

/** Reward items by calendar month, repeating every four months. */
export const BOSS_REWARDS: readonly string[] = ['crown', 'mask', 'bell', 'lantern'];

export interface DamageEvent {
  date: IsoDate;
  /** HP removed, a whole number of at least 1. */
  hp: number;
  /** `saved`: spent less than the day's share of the budget; `transfer`: moved to savings. */
  source: 'saved' | 'transfer';
}

/** One HP per euro, a quarter of the budget; 0 without a budget. */
export function bossMaxHp(budgetCents: Cents): number {
  return budgetCents > 0 ? Math.round(budgetCents / HP_BUDGET_DIVISOR / 100) : 0;
}

export function rewardForMonth(month: MonthKey): string {
  const index = Number(month.slice(5, 7)) - 1;
  return BOSS_REWARDS[index % BOSS_REWARDS.length];
}

/** Days from `today` to the last day of its month; 0 on the last day. */
export function daysLeftInMonth(today: IsoDate): number {
  return daysInMonthOf(today) - Number(today.slice(8, 10));
}

/**
 * Damage dealt to the boss of `month`, oldest first. Every finished day of the month (before
 * `today`, and on or after `from`) deals the part of its budget share (budget / days in month) that was not spent, and
 * every savings transfer deals its amount. Fractions of a euro are dropped.
 */
export function damageEvents(
  data: StoreData,
  month: MonthKey,
  today: IsoDate,
  from: IsoDate = `${month}-01`,
): DamageEvent[] {
  const events: DamageEvent[] = [];
  const budget = totalBudget(data.categories, month);
  const days = daysInMonthOf(`${month}-01`);
  if (budget > 0) {
    const allowance = budget / days;
    for (let day = 1; day <= days; day++) {
      const date = addDays(`${month}-01`, day - 1);
      if (date >= today) break;
      if (date < from) continue;
      const spent = data.transactions
        .filter((t) => t.date === date)
        .reduce((sum, t) => sum + t.amountCents, 0);
      const hp = Math.floor(Math.max(0, allowance - spent) / 100);
      if (hp > 0) events.push({ date, hp, source: 'saved' });
    }
  }
  for (const t of data.savingsTransfers ?? []) {
    const hp = Math.floor(t.amountCents / 100);
    if (t.date.startsWith(month) && hp > 0) events.push({ date: t.date, hp, source: 'transfer' });
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

/** HP left after `events`; never below 0. */
export function remainingHp(maxHp: number, events: readonly DamageEvent[]): number {
  return Math.max(0, maxHp - events.reduce((sum, e) => sum + e.hp, 0));
}

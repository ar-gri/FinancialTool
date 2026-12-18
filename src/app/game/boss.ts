import { Cents, Category, IsoDate, MonthKey, StoreData } from '../data/model';
import { addMonths } from '../data/month';
import { isVariableCategory, limitInMonth, monthOf } from '../data/selectors';
import { partsOf } from '../data/split';
import { bossesOfGroup } from './bosses';
import { daysInMonthOf } from './days';

export { BOSS_NAME } from './bosses';

/** Reward items by calendar month, repeating every four months. */
export const BOSS_REWARDS: readonly string[] = ['crown', 'mask', 'bell', 'lantern'];

/** Day of the next month on which a finished month's boss is settled; later bank bookings still count until then. */
export const SETTLE_DAY = 4;

/** Bonus XP for finishing at or below this share of the variable limits. */
export const BONUS_SHARE = 0.9;
export const BOSS_BONUS_XP = 50;

/** The boss looks wounded once its HP is below this share of its maximum. */
export const WOUNDED_BELOW = 0.25;

/** Whether a boss with `hp` of `maxHp` is badly hurt. */
export function isWounded(hp: number, maxHp: number): boolean {
  return maxHp > 0 && hp / maxHp < WOUNDED_BELOW;
}

export interface BossStanding {
  /** Sum of the limits of the variable categories that count. */
  limitCents: Cents;
  /** Spend in those categories during the month. */
  spentCents: Cents;
}

/** The categories the boss counts: variable, active and with a limit in `month`. */
export function countedCategories(
  categories: readonly Category[],
  month: MonthKey,
): Map<string, Cents> {
  const counted = new Map<string, Cents>();
  for (const c of categories) {
    const limit = limitInMonth(c, month);
    if (c.paused || !isVariableCategory(c) || !limit || limit <= 0) continue;
    counted.set(c.id, limit);
  }
  return counted;
}

/** Variable limits and spend of `month`; fixed, paused and unlimited categories count for neither. */
export function bossStanding(data: StoreData, month: MonthKey): BossStanding {
  const counted = countedCategories(data.categories, month);
  let limitCents = 0;
  for (const limit of counted.values()) limitCents += limit;
  let spentCents = 0;
  for (const t of data.transactions) {
    if (monthOf(t.date) !== month) continue;
    for (const part of partsOf(t)) {
      if (counted.has(part.categoryId)) spentCents += part.amountCents;
    }
  }
  return { limitCents, spentCents };
}

/** One HP per euro of the variable limits; 0 without limits. */
export function bossMaxHp(limitCents: Cents): number {
  return limitCents > 0 ? Math.round(limitCents / 100) : 0;
}

export function rewardForMonth(month: MonthKey): string {
  const index = Number(month.slice(5, 7)) - 1;
  return BOSS_REWARDS[index % BOSS_REWARDS.length];
}

/** FNV-1a hash of a text, a stable number on every device. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * The boss of `month`: picked from the bosses of the month's reward group by a hash of the month
 * key, so it is the same on every device and after a reload. Consecutive months always have
 * different reward groups, so the boss never repeats in a row; if the rotation ever changes,
 * the spec that scans the years 2020 to 2100 fails.
 */
export function bossForMonth(month: MonthKey): string {
  const pool = bossesOfGroup(rewardForMonth(month));
  return pool[hash(month) % pool.length].id;
}

/** Days from `today` to the last day of its month; 0 on the last day. */
export function daysLeftInMonth(today: IsoDate): number {
  return daysInMonthOf(today) - Number(today.slice(8, 10));
}

/** The limits spread evenly over the month: the share that should be spent by the end of yesterday. */
export function paceCents(limitCents: Cents, month: MonthKey, today: IsoDate): Cents {
  const current = monthOf(today);
  if (current < month) return 0;
  if (current > month) return limitCents;
  const days = daysInMonthOf(`${month}-01`);
  const finished = Number(today.slice(8, 10)) - 1;
  return (limitCents * finished) / days;
}

/** Pace minus spend: positive when ahead of the plan, negative when behind it. */
export function leadCents(standing: BossStanding, month: MonthKey, today: IsoDate): Cents {
  return Math.round(paceCents(standing.limitCents, month, today) - standing.spentCents);
}

/**
 * Boss HP: `limits - 2 * pace + spent` in euros, kept between 1 and the maximum while the month
 * runs, so the boss never dies before the month is over. After the month only the overspend is
 * left, which is 0 when the budget was kept.
 */
export function bossHp(standing: BossStanding, month: MonthKey, today: IsoDate): number {
  const maxHp = bossMaxHp(standing.limitCents);
  if (monthOf(today) > month) {
    return Math.min(
      maxHp,
      Math.max(0, Math.round((standing.spentCents - standing.limitCents) / 100)),
    );
  }
  const pace = paceCents(standing.limitCents, month, today);
  const cents = standing.limitCents - 2 * pace + standing.spentCents;
  return Math.min(maxHp, Math.max(1, Math.round(cents / 100)));
}

/** First day on which the boss of `month` is settled for good. */
export function settleDate(month: MonthKey): IsoDate {
  return `${addMonths(month, 1)}-${String(SETTLE_DAY).padStart(2, '0')}`;
}

/** The variable budget was kept: spend does not exceed the limits. */
export function budgetKept(standing: BossStanding): boolean {
  return standing.limitCents > 0 && standing.spentCents <= standing.limitCents;
}

/** Spend is at or below 90 % of the limits. */
export function earnsBonus(standing: BossStanding): boolean {
  return standing.limitCents > 0 && standing.spentCents <= standing.limitCents * BONUS_SHARE;
}

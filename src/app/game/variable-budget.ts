import { Cents, Category, MonthKey, StoreData } from '../data/model';
import { isVariableCategory, limitInMonth } from '../data/selectors';
import { partsOf } from '../data/split';

/**
 * Finishing at or below this share of the variable limits (in percent) counts as clearly under
 * budget and earns the bonus.
 */
export const CLEARLY_UNDER_PERCENT = 90;

/**
 * The limit of every variable category that has a limit in `month`, by category id. Fixed costs,
 * categories without a limit and paused categories are left out: they count neither as budget nor
 * as spend. This is the definition of "keeping the budgets" for XP, streaks, quests and badges.
 */
export function variableLimits(categories: readonly Category[], month: MonthKey) {
  const limits = new Map<string, Cents>();
  for (const category of categories) {
    if (category.paused || !isVariableCategory(category)) continue;
    const limit = limitInMonth(category, month);
    if (limit && limit > 0) limits.set(category.id, limit);
  }
  return limits;
}

export interface VariableMonth {
  /** Sum of the variable limits of the month. */
  limitCents: Cents;
  /** Spend in those categories during the month; split expenses count by their parts. */
  spentCents: Cents;
  /** The summed spend is within the summed limits. */
  kept: boolean;
  /** The summed spend is at most `CLEARLY_UNDER_PERCENT` of the summed limits. */
  clearlyUnder: boolean;
}

/** How `month` went against the variable budgets; `null` when it has no variable limit. */
export function variableMonth(data: StoreData, month: MonthKey): VariableMonth | null {
  const limits = variableLimits(data.categories, month);
  if (limits.size === 0) return null;
  let limitCents = 0;
  for (const limit of limits.values()) limitCents += limit;
  let spentCents = 0;
  for (const t of data.transactions) {
    if (!t.date.startsWith(month)) continue;
    for (const part of partsOf(t)) if (limits.has(part.categoryId)) spentCents += part.amountCents;
  }
  return {
    limitCents,
    spentCents,
    kept: spentCents <= limitCents,
    clearlyUnder: spentCents * 100 <= limitCents * CLEARLY_UNDER_PERCENT,
  };
}

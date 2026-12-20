import { GameState, IsoDate, StoreData } from '../data/model';
import { WARDROBE_ITEMS } from './items';
import { isCompleted, savedCents } from './goals';
import { currentStreak, currentStreakStart, keptDays } from './streak';

/** Gold for a month finished within the variable budgets. */
export const GOLD_MONTH_KEPT = 100;

/** Gold for finishing a month at or below 90 % of the variable budgets, on top of the month. */
export const GOLD_BOSS_BONUS = 50;

/** Gold for reaching a savings goal, paid once per goal. */
export const GOLD_GOAL_COMPLETED = 150;

/** Gold for a streak reaching this many days, paid once per streak. */
export const GOLD_STREAK_MILESTONES: ReadonlyMap<number, number> = new Map([
  [7, 50],
  [14, 100],
]);

/** Gold for finishing (not skipping) a month's reflection, paid once per month. */
export const GOLD_REFLECTION = 50;

/** Share of the old XP that old saves get as starting gold. */
const GOLD_PER_XP = 0.5;

/** One-time gold payouts by key (`quest:`, `month:`, `boss:`, `goal:`, `streak:`, `reflection:`) with their amount. */
export type Payouts = Record<string, number>;

export const sumPayouts = (payouts: Payouts): number =>
  Object.values(payouts).reduce((sum, amount) => sum + amount, 0);

export const reflectionKey = (month: string): string => `reflection:${month}`;

export const goalKey = (goalId: string): string => `goal:${goalId}`;

/**
 * The streak payout keys the running streak has reached, with their milestone. The key holds the
 * day the streak started, so a milestone pays once per streak.
 */
export function reachedStreakKeys(data: StoreData, today: IsoDate): [string, number][] {
  const days = keptDays(data, today);
  const start = currentStreakStart(days, today);
  const length = currentStreak(days, today);
  if (start === null) return [];
  return [...GOLD_STREAK_MILESTONES.keys()]
    .filter((milestone) => length >= milestone)
    .map((milestone) => [`streak:${start}:${milestone}`, milestone]);
}

/**
 * Gold the user can spend now. Known limit, accepted: two devices that each buy a different item
 * before they sync can end up above what was earned. The balance then floors at 0 instead of
 * going negative, and no item is taken away.
 */
export function goldBalance(game: GameState): number {
  const spent = game.boughtItems.reduce(
    (sum, id) => sum + (WARDROBE_ITEMS.find((i) => i.id === id)?.price ?? 0),
    0,
  );
  return Math.max(0, game.goldEarned - spent);
}

/**
 * Fills the fields of a game state saved by an older version. Saves from before gold start with
 * half their XP as gold (`goldBase`); items they already own stay owned and cost nothing. Goals
 * already finished and the running streak's milestones are marked paid for nothing, so the
 * history pays no windfall.
 */
export function migrateGame(empty: GameState, data: StoreData, today: IsoDate): GameState {
  const saved: Partial<GameState> | undefined = data.game;
  const game = { ...empty, ...saved };
  game.goldBase = saved?.goldBase ?? saved?.goldEarned ?? Math.floor(game.xp * GOLD_PER_XP);
  game.goldEarned = saved?.goldEarned ?? game.goldBase;
  if (saved?.goldPaid) return game;
  // #74 handed these out by level; items are bought now, so an old save keeps what its level earned.
  const byLevel = [
    ['hachimaki', 3],
    ['bowtie', 10],
  ] as const;
  const earned = byLevel.filter(
    ([id, level]) => game.level >= level && !game.ownedItems.includes(id),
  );
  game.ownedItems = [...game.ownedItems, ...earned.map(([id]) => id)];
  const transfers = data.savingsTransfers ?? [];
  const finishedGoals = (data.goals ?? []).filter((g) => isCompleted(g, savedCents(g, transfers)));
  const keys = [
    ...finishedGoals.map((g) => goalKey(g.id)),
    ...reachedStreakKeys({ ...data, game }, today).map(([key]) => key),
  ];
  game.goldPaid = Object.fromEntries(keys.map((key) => [key, 0]));
  return game;
}

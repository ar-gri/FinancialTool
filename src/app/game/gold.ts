import { GameState } from '../data/model';
import { WARDROBE_ITEMS } from './items';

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

/** Share of the old XP that old saves get as starting gold. */
const GOLD_PER_XP = 0.5;

/** Gold the user can spend now. */
export function goldBalance(game: GameState): number {
  const spent = game.boughtItems.reduce(
    (sum, id) => sum + (WARDROBE_ITEMS.find((i) => i.id === id)?.price ?? 0),
    0,
  );
  return Math.max(0, game.goldEarned - spent);
}

/**
 * Fills the fields of a game state saved by an older version. Saves from before gold start with
 * half their XP as gold; items they already own stay owned and cost nothing.
 */
export function migrateGame(empty: GameState, saved: Partial<GameState> | undefined): GameState {
  const game = { ...empty, ...saved };
  if (saved?.goldEarned === undefined) game.goldEarned = Math.floor(game.xp * GOLD_PER_XP);
  return game;
}

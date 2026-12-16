/**
 * XP for every expense the user enters by hand (cash). Synced, imported and recurring bookings
 * give none. Keep it at 10 or lower so splitting expenses cannot farm XP.
 */
export const XP_PER_EXPENSE = 10;

/** XP for finishing a month within the variable budgets; the main source of XP. */
export const XP_MONTH_KEPT = 100;

/** Extra XP for finishing a month at or below 90 % of the variable budgets. */
export const XP_MONTH_UNDER = 50;

/** XP at which `level` starts: level 1 at 0, level 2 at 18, level 10 at 1458. */
export function xpForLevel(level: number): number {
  return 18 * (level - 1) ** 2;
}

export function levelForXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 18)) + 1;
}

export interface LevelProgress {
  level: number;
  /** XP earned inside the current level. */
  into: number;
  /** XP the current level spans. */
  span: number;
}

export function levelProgress(xp: number): LevelProgress {
  const level = levelForXp(xp);
  const start = xpForLevel(level);
  return { level, into: xp - start, span: xpForLevel(level + 1) - start };
}

import {
  levelForXp,
  levelProgress,
  XP_MONTH_KEPT,
  XP_MONTH_UNDER,
  XP_PER_EXPENSE,
  xpForLevel,
} from './xp';

describe('xp', () => {
  it('starts at level 1 and never goes below it', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(-5)).toBe(1);
  });

  it('changes level exactly at the threshold', () => {
    expect(levelForXp(xpForLevel(2) - 1)).toBe(1);
    expect(levelForXp(xpForLevel(2))).toBe(2);
    expect(levelForXp(xpForLevel(10) - 1)).toBe(9);
    expect(levelForXp(xpForLevel(10))).toBe(10);
  });

  it('puts the sample data XP (1240) on level 9', () => {
    expect(levelForXp(1240)).toBe(9);
  });

  it('reports progress inside the level', () => {
    expect(levelProgress(0)).toEqual({ level: 1, into: 0, span: 18 });
    expect(levelProgress(30)).toEqual({ level: 2, into: 12, span: 54 });
  });

  it('keeps the per-expense XP small and makes the month the main source', () => {
    expect(XP_PER_EXPENSE).toBeLessThanOrEqual(10);
    expect(XP_MONTH_KEPT).toBeGreaterThan(5 * XP_PER_EXPENSE);
    expect(XP_MONTH_UNDER).toBe(50);
  });

  it('reaches a sensible level in a year of kept months', () => {
    // A kept month with the bonus every other month, plus about 5 cash expenses and a quest a month.
    const year = 12 * (XP_MONTH_KEPT + 5 * XP_PER_EXPENSE) + 6 * XP_MONTH_UNDER + 4 * 70;
    expect(levelForXp(year)).toBeGreaterThanOrEqual(10);
    expect(levelForXp(year)).toBeLessThanOrEqual(12);
  });
});

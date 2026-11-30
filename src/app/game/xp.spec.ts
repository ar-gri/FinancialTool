import { levelForXp, levelProgress, xpForLevel } from './xp';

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
});

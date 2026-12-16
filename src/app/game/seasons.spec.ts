import { SEASON_ACCENT, SEASONS, seasonOf } from './seasons';

describe('seasonOf', () => {
  it('maps every month of the year', () => {
    const expected = [
      'winter',
      'winter',
      'spring',
      'spring',
      'spring',
      'summer',
      'summer',
      'summer',
      'autumn',
      'autumn',
      'autumn',
      'winter',
    ];
    expected.forEach((season, i) => {
      expect(seasonOf(`2026-${String(i + 1).padStart(2, '0')}`)).toBe(season);
    });
  });

  it('has a pastel accent per season', () => {
    expect(SEASONS.map((s) => SEASON_ACCENT[s])).toEqual([
      'var(--cat-sakura)',
      'var(--cat-sky)',
      'var(--cat-apricot)',
      'var(--cat-wisteria)',
    ]);
  });
});

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

/** Meteorological seasons: March to May, June to August, September to November, else winter. */
export function seasonOf(month: string): Season {
  const m = Number(month.slice(5, 7));
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}

/** Accent colour of the seasonal decor, a pastel theme variable. */
export const SEASON_ACCENT: Record<Season, string> = {
  spring: 'var(--cat-sakura)',
  summer: 'var(--cat-sky)',
  autumn: 'var(--cat-apricot)',
  winter: 'var(--cat-wisteria)',
};

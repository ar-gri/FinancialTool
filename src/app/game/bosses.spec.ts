import { addMonths } from '../data/month';
import { de } from '../i18n/de';
import { en } from '../i18n/en';
import { TextKey } from '../i18n/en';
import { BOSS_NAME, bossForMonth, rewardForMonth } from './boss';
import { BOSSES, BossGroup, bossDef, bossLabel, bossesOfGroup } from './bosses';
import { englishTranslate } from '../i18n/translate';

const GROUPS: BossGroup[] = ['crown', 'mask', 'bell', 'lantern'];

function months(from = '2020-01', to = '2100-12'): string[] {
  const out: string[] = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
  return out;
}

describe('boss catalogue', () => {
  it('has the eight yokai bosses, the three Mochi bosses and the Waste Oni', () => {
    expect(BOSSES).toHaveLength(12);
    expect(new Set(BOSSES.map((b) => b.id)).size).toBe(12);
    expect(bossDef(BOSS_NAME)?.group).toBe('crown');
  });

  it('keeps the old stored name of the Waste Oni', () => {
    expect(BOSS_NAME).toBe('Waste Oni');
  });

  it('has at least two bosses in every group', () => {
    for (const group of GROUPS) expect(bossesOfGroup(group).length).toBeGreaterThanOrEqual(2);
  });

  it('knows nothing about unknown or custom names', () => {
    expect(bossDef('My own boss')).toBeUndefined();
    expect(bossLabel('My own boss', englishTranslate)).toBe('My own boss');
  });

  it('has a name, description and taunt in English and German for every boss', () => {
    for (const b of BOSSES) {
      for (const part of ['desc', 'taunt'] as const) {
        const key = `boss.${b.slug}.${part}` as TextKey;
        expect(en[key], key).toBeTruthy();
        expect(de[key], key).toBeTruthy();
      }
      expect(bossLabel(b.id, englishTranslate)).toBeTruthy();
    }
  });
});

describe('bossForMonth', () => {
  it('is stable for a month', () => {
    expect(bossForMonth('2026-12')).toBe(bossForMonth('2026-12'));
    expect(bossForMonth('2026-12')).toBe('daifuku-thief');
  });

  it('always matches the reward group of the month', () => {
    for (const month of months()) {
      expect(bossDef(bossForMonth(month))?.group, month).toBe(rewardForMonth(month));
    }
  });

  it('is never the same boss as in the previous month', () => {
    for (const month of months('2020-02')) {
      expect(bossForMonth(month), month).not.toBe(bossForMonth(addMonths(month, -1)));
    }
  });

  it('lets every boss of a group appear', () => {
    for (const group of GROUPS) {
      const seen = new Set(
        months()
          .filter((m) => rewardForMonth(m) === group)
          .map(bossForMonth),
      );
      expect([...seen].sort()).toEqual(
        bossesOfGroup(group)
          .map((b) => b.id)
          .sort(),
      );
    }
  });
});

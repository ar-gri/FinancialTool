import { emptyData } from '../data/store';
import { Category, StoreData } from '../data/model';
import {
  bossHp,
  bossMaxHp,
  bossStanding,
  budgetKept,
  daysLeftInMonth,
  earnsBonus,
  isWounded,
  leadCents,
  paceCents,
  rewardForMonth,
  settleDate,
} from './boss';

const cat = (id: string, limit: number | null, over: Partial<Category> = {}): Category => ({
  id,
  name: id.toUpperCase(),
  icon: 'x',
  color: '#000',
  monthlyLimitCents: limit,
  ...over,
});

function dataWith(categories: Category[], spend: [string, number, string?][] = []): StoreData {
  const d = emptyData();
  d.categories = categories;
  d.transactions = spend.map(([date, amountCents, categoryId], i) => ({
    id: `t${i}`,
    amountCents,
    categoryId: categoryId ?? categories[0].id,
    date,
    note: '',
    source: 'manual',
  }));
  return d;
}

describe('isWounded', () => {
  it('is true only below a quarter of the HP', () => {
    expect(isWounded(149, 600)).toBe(true);
    expect(isWounded(150, 600)).toBe(false);
    expect(isWounded(600, 600)).toBe(false);
    expect(isWounded(0, 0)).toBe(false);
  });
});

describe('boss', () => {
  it('sets max HP to the variable limits in euros', () => {
    expect(bossMaxHp(80000)).toBe(800);
    expect(bossMaxHp(0)).toBe(0);
  });

  it('picks the reward by calendar month and repeats it', () => {
    expect(rewardForMonth('2026-01')).toBe('crown');
    expect(rewardForMonth('2026-11')).toBe('bell');
    expect(rewardForMonth('2027-05')).toBe('crown');
  });

  it('counts days left without today', () => {
    expect(daysLeftInMonth('2026-11-26')).toBe(4);
    expect(daysLeftInMonth('2026-11-30')).toBe(0);
  });

  it('settles on the 4th of the next month', () => {
    expect(settleDate('2026-11')).toBe('2026-12-04');
    expect(settleDate('2026-12')).toBe('2027-01-04');
  });

  describe('bossStanding', () => {
    it('counts only variable, active categories with a limit', () => {
      const data = dataWith(
        [
          cat('a', 30000),
          cat('b', 50000),
          cat('rent', 90000),
          cat('fixed', 10000, { variable: false }),
          cat('paused', 20000, { paused: true }),
          cat('free', null),
        ],
        [
          ['2026-11-02', 10000, 'a'],
          ['2026-11-03', 5000, 'rent'],
          ['2026-11-03', 5000, 'fixed'],
          ['2026-11-03', 5000, 'paused'],
          ['2026-11-03', 5000, 'free'],
          ['2026-10-30', 9999, 'b'],
        ],
      );
      expect(bossStanding(data, '2026-11')).toEqual({ limitCents: 80000, spentCents: 10000 });
    });

    it('counts split transactions by their parts', () => {
      const data = dataWith([cat('a', 30000), cat('rent', 90000)]);
      data.transactions = [
        {
          id: 's',
          amountCents: 3000,
          categoryId: 'a',
          date: '2026-11-02',
          note: '',
          source: 'manual',
          splits: [
            { categoryId: 'a', amountCents: 1000 },
            { categoryId: 'rent', amountCents: 2000 },
          ],
        },
      ];
      expect(bossStanding(data, '2026-11').spentCents).toBe(1000);
    });

    it('uses the limits that applied in the month', () => {
      const data = dataWith([
        cat('a', 50000, { limitHistory: [{ until: '2026-10', limitCents: 20000 }] }),
      ]);
      expect(bossStanding(data, '2026-10').limitCents).toBe(20000);
      expect(bossStanding(data, '2026-11').limitCents).toBe(50000);
    });
  });

  describe('HP', () => {
    // 30 000 cents over 30 days = 10 € of pace per day.
    const standing = (spentCents: number) => ({ limitCents: 30000, spentCents });

    it('follows limits - 2 * pace + spent', () => {
      // 10 finished days: pace 100 €, spent 100 € -> 300 - 200 + 100 = 200.
      expect(bossHp(standing(10000), '2026-11', '2026-11-11')).toBe(200);
      expect(leadCents(standing(10000), '2026-11', '2026-11-11')).toBe(0);
    });

    it('falls faster than the calendar when spending less', () => {
      expect(bossHp(standing(4000), '2026-11', '2026-11-11')).toBe(140);
      expect(leadCents(standing(4000), '2026-11', '2026-11-11')).toBe(6000);
    });

    it('is healed by spending more, but never above the maximum', () => {
      expect(bossHp(standing(15000), '2026-11', '2026-11-11')).toBe(250);
      expect(bossHp(standing(90000), '2026-11', '2026-11-11')).toBe(300);
    });

    it('stays at 1 HP at best while the month runs', () => {
      expect(bossHp(standing(0), '2026-11', '2026-11-30')).toBe(1);
      expect(bossHp(standing(0), '2026-11', '2026-11-20')).toBe(1);
    });

    it('is full on the 1st and falls evenly on an even pace', () => {
      expect(bossHp(standing(0), '2026-11', '2026-11-01')).toBe(300);
      // The last day still has a day's share left: 10 HP.
      expect(bossHp(standing(29000), '2026-11', '2026-11-30')).toBe(10);
    });

    it('is the overspend after the month, 0 when the budget was kept', () => {
      expect(bossHp(standing(25000), '2026-11', '2026-12-02')).toBe(0);
      expect(bossHp(standing(30000), '2026-11', '2026-12-02')).toBe(0);
      expect(bossHp(standing(32000), '2026-11', '2026-12-02')).toBe(20);
    });

    it('has no pace before the month', () => {
      expect(paceCents(30000, '2026-12', '2026-11-20')).toBe(0);
    });
  });

  describe('win condition', () => {
    it('nets categories: 100 € over in one and 200 € under in another wins', () => {
      const data = dataWith(
        [cat('a', 10000), cat('b', 30000)],
        [
          ['2026-11-02', 20000, 'a'],
          ['2026-11-03', 10000, 'b'],
        ],
      );
      const standing = bossStanding(data, '2026-11');
      expect(standing.spentCents).toBe(30000);
      expect(budgetKept(standing)).toBe(true);
    });

    it('loses when the total is exceeded and needs a limit to win', () => {
      expect(budgetKept({ limitCents: 30000, spentCents: 30001 })).toBe(false);
      expect(budgetKept({ limitCents: 0, spentCents: 0 })).toBe(false);
    });

    it('grants the bonus from 90 % downwards', () => {
      expect(earnsBonus({ limitCents: 10000, spentCents: 9000 })).toBe(true);
      expect(earnsBonus({ limitCents: 10000, spentCents: 9001 })).toBe(false);
    });
  });
});

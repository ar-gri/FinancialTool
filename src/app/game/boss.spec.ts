import { emptyData } from '../data/store';
import { StoreData } from '../data/model';
import { bossMaxHp, damageEvents, daysLeftInMonth, remainingHp, rewardForMonth } from './boss';

function dataWith(budgetCents: number, spend: [string, number][] = []): StoreData {
  const d = emptyData();
  d.categories = [
    { id: 'c', name: 'C', icon: 'x', color: '#000', monthlyLimitCents: budgetCents || null },
  ];
  d.transactions = spend.map(([date, amountCents], i) => ({
    id: `t${i}`,
    amountCents,
    categoryId: 'c',
    date,
    note: '',
    source: 'manual',
  }));
  return d;
}

describe('boss', () => {
  it('sets max HP to a quarter of the budget in euros', () => {
    expect(bossMaxHp(240000)).toBe(600);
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

  describe('damageEvents', () => {
    it('turns each finished day under its budget share into damage', () => {
      // 30 000 cents over 30 days = 1000 cents (10 €) per day.
      const data = dataWith(30000, [['2026-11-02', 400]]);
      const events = damageEvents(data, '2026-11', '2026-11-04');
      expect(events).toEqual([
        { date: '2026-11-01', hp: 10, source: 'saved' },
        { date: '2026-11-02', hp: 6, source: 'saved' },
        { date: '2026-11-03', hp: 10, source: 'saved' },
      ]);
    });

    it('ignores days before the start date', () => {
      const events = damageEvents(dataWith(30000), '2026-11', '2026-11-04', '2026-11-03');
      expect(events).toEqual([{ date: '2026-11-03', hp: 10, source: 'saved' }]);
    });

    it('deals no damage on days over the allowance or today', () => {
      const data = dataWith(30000, [
        ['2026-11-01', 5000],
        ['2026-11-02', 100000],
      ]);
      expect(damageEvents(data, '2026-11', '2026-11-02')).toEqual([]);
    });

    it('adds savings transfers of that month only', () => {
      const data = dataWith(0);
      data.savingsTransfers = [
        { id: 'a', amountCents: 5099, date: '2026-11-05' },
        { id: 'b', amountCents: 9900, date: '2026-10-31' },
        { id: 'c', amountCents: 50, date: '2026-11-06' },
      ];
      expect(damageEvents(data, '2026-11', '2026-11-10')).toEqual([
        { date: '2026-11-05', hp: 50, source: 'transfer' },
      ]);
    });

    it('has no damage without a budget or in a future month', () => {
      expect(damageEvents(dataWith(0), '2026-11', '2026-11-10')).toEqual([]);
      expect(damageEvents(dataWith(30000), '2026-12', '2026-11-10')).toEqual([]);
    });

    it('covers a whole past month', () => {
      expect(damageEvents(dataWith(30000), '2026-10', '2026-11-10')).toHaveLength(31);
    });
  });

  it('never lets HP drop below 0', () => {
    const events = [{ date: '2026-11-01', hp: 80, source: 'transfer' as const }];
    expect(remainingHp(100, events)).toBe(20);
    expect(remainingHp(50, events)).toBe(0);
  });
});

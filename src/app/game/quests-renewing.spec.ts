import { Category, PastBoss, StoreData, Transaction } from '../data/model';
import { emptyData } from '../data/store';
import { QUESTS, questStatuses } from './quests';
import { reconcileGame } from './reconcile';

let n = 0;
const tx = (date: string, over: Partial<Transaction> = {}): Transaction => ({
  id: String(n++),
  amountCents: 100,
  categoryId: 'food',
  date,
  note: '',
  source: 'manual',
  ...over,
});
// 310 € of variable limit in a 31-day month: a day over 10 € is over the pace.
const food: Category = {
  id: 'food',
  name: 'Food',
  icon: 'x',
  color: '#fff',
  monthlyLimitCents: 31000,
};
const unlimited: Category = { ...food, monthlyLimitCents: null };
const rent: Category = { ...food, id: 'rent', name: 'Rent', variable: false };
const world = (transactions: Transaction[], categories: Category[] = [food]): StoreData => ({
  ...emptyData(),
  categories,
  transactions,
});
const quest = (d: StoreData, today: string, id: string) =>
  questStatuses(d, today).find((q) => q.id === id)!;
const day = (d: number, month = '2026-12') => `${month}-${String(d).padStart(2, '0')}`;
const buys = (days: number[], amountCents = 100, month = '2026-12') =>
  days.map((d) => tx(day(d, month), { amountCents }));

// The week 2026-12-07 to 2026-12-13 (2026-W50) is judged on Wednesday 2026-12-16,
// the month 2026-12 on 2027-01-04.
const WEEK_DAY = '2026-12-16';
const MONTH_DAY = '2027-01-04';

describe('renewing quests', () => {
  describe('calm-days', () => {
    const frame = [tx(day(1)), tx(day(14))];
    it('is earned with 2 days without variable spending', () => {
      const d = world([...frame, ...buys([7, 8, 9, 10, 11])]);
      expect(quest(d, WEEK_DAY, 'calm-days')).toMatchObject({
        lastDone: true,
        earnedKey: 'calm-days:2026-W50',
      });
    });
    it('is not earned with only 1 calm day', () => {
      const d = world([...frame, ...buys([7, 8, 9, 10, 11, 12])]);
      expect(quest(d, WEEK_DAY, 'calm-days')).toMatchObject({ lastDone: false, earnedKey: null });
    });
    it('does not count recurring bookings and fixed costs as spending', () => {
      const d = world(
        [
          ...frame,
          ...buys([7, 8, 9, 10, 11]),
          tx(day(12), { source: 'recurring' }),
          tx(day(13), { categoryId: 'rent' }),
        ],
        [food, rent],
      );
      expect(quest(d, WEEK_DAY, 'calm-days').lastDone).toBe(true);
    });
    it('needs a variable limit and bookings', () => {
      expect(quest(world(frame, [unlimited]), WEEK_DAY, 'calm-days').lastDone).toBe(false);
      expect(quest(world([]), WEEK_DAY, 'calm-days').lastDone).toBe(false);
    });
    it('does not count days after the last booking', () => {
      const d = world([tx(day(1)), ...buys([7, 8, 9, 10, 11, 12])]);
      expect(quest(d, WEEK_DAY, 'calm-days').lastDone).toBe(false);
    });
    it('shows live progress of the current week and the time left, not yet paid', () => {
      const d = world(
        [tx(day(1)), tx(day(14)), ...buys([15]), tx(day(17), { categoryId: 'rent' })],
        [food, rent],
      );
      const s = quest(d, '2026-12-17', 'calm-days');
      expect(s).toMatchObject({ periodKey: '2026-W51', daysLeft: 3, current: 1, target: 2 });
      expect(s.done).toBe(false);
    });
    it('is paid once per week: a recorded week earns nothing again', () => {
      const d = world([...frame, ...buys([7, 8, 9, 10, 11])]);
      d.game.completedQuests = ['calm-days:2026-W50'];
      expect(quest(d, WEEK_DAY, 'calm-days')).toMatchObject({ lastDone: true, earnedKey: null });
    });
  });

  describe('early-warning', () => {
    const frame = [tx(day(1))];
    it('is earned with a positive forecast read on the Sunday of the week', () => {
      const d = world([...frame, tx(day(8), { amountCents: 1000 })]);
      expect(quest(d, WEEK_DAY, 'early-warning')).toMatchObject({
        lastDone: true,
        earnedKey: 'early-warning:2026-W50',
      });
    });
    it('is not earned when the pace overshoots the limit', () => {
      const d = world([...frame, tx(day(8), { amountCents: 20000 })]);
      expect(quest(d, WEEK_DAY, 'early-warning').lastDone).toBe(false);
    });
    it('ignores spending after the Sunday and recurring bookings', () => {
      const d = world([
        ...frame,
        tx(day(14), { amountCents: 90000 }),
        tx(day(9), { amountCents: 90000, source: 'recurring' }),
      ]);
      expect(quest(d, WEEK_DAY, 'early-warning').lastDone).toBe(true);
    });
    it('weighs a weekend-heavy week by its weekend days: spent on a Saturday stays on track', () => {
      // Read on Sunday 2026-12-13: 15 weight units so far of 35 in the month, limit 310 €.
      // 132 € projects to 308 € (weighted, positive); a plain per-day average would give 315 €.
      const d = world([...frame, tx(day(12), { amountCents: 13100 })]);
      expect(quest(d, WEEK_DAY, 'early-warning').lastDone).toBe(true);
      const over = world([...frame, tx(day(12), { amountCents: 13400 })]);
      expect(quest(over, WEEK_DAY, 'early-warning').lastDone).toBe(false);
    });
    it('is unavailable without a variable limit or without bookings', () => {
      expect(quest(world(frame, [unlimited]), WEEK_DAY, 'early-warning').lastDone).toBe(false);
      expect(quest(world([]), WEEK_DAY, 'early-warning').lastDone).toBe(false);
    });
    it('reads the last finished day in the running week', () => {
      const over = world([...frame, tx(day(15), { amountCents: 30000 })]);
      expect(quest(over, '2026-12-16', 'early-warning').current).toBe(0);
      // On Monday nothing of the week has finished yet.
      expect(quest(world(frame), '2026-12-14', 'early-warning').current).toBe(0);
      expect(quest(world([...frame, tx(day(14))]), '2026-12-16', 'early-warning').current).toBe(1);
    });
  });

  describe('perfect-month', () => {
    const fun: Category = { ...food, id: 'fun', name: 'Fun', monthlyLimitCents: 5000 };
    it('is earned when every limited variable category stays within its limit', () => {
      const d = world(
        [tx(day(3), { amountCents: 31000 }), tx(day(4), { amountCents: 5000, categoryId: 'fun' })],
        [food, fun],
      );
      expect(quest(d, MONTH_DAY, 'perfect-month')).toMatchObject({
        lastDone: true,
        earnedKey: 'perfect-month:2026-12',
      });
    });
    it('is not earned when one category is over', () => {
      const d = world(
        [tx(day(3)), tx(day(4), { amountCents: 5001, categoryId: 'fun' })],
        [food, fun],
      );
      expect(quest(d, MONTH_DAY, 'perfect-month').lastDone).toBe(false);
    });
    it('is judged on the settle day, not before', () => {
      expect(quest(world([tx(day(3))]), '2027-01-03', 'perfect-month').earnedKey).toBeNull();
    });
    it('is unavailable without a limit or without bookings', () => {
      expect(quest(world([tx(day(3))], [unlimited]), MONTH_DAY, 'perfect-month').lastDone).toBe(
        false,
      );
      expect(quest(world([]), MONTH_DAY, 'perfect-month').lastDone).toBe(false);
    });
  });

  describe('beat-last-month', () => {
    const two = (november: number, december: number) =>
      world([
        tx(day(10, '2026-11'), { amountCents: november }),
        tx(day(10), { amountCents: december }),
      ]);
    it('is earned when variable spending is lower than in the previous month', () => {
      expect(quest(two(20000, 10000), MONTH_DAY, 'beat-last-month')).toMatchObject({
        lastDone: true,
        earnedKey: 'beat-last-month:2026-12',
      });
    });
    it('is not earned with equal or higher spending', () => {
      expect(quest(two(10000, 10000), MONTH_DAY, 'beat-last-month').lastDone).toBe(false);
      expect(quest(two(10000, 20000), MONTH_DAY, 'beat-last-month').lastDone).toBe(false);
    });
    it('is unavailable in the first month and without a limit', () => {
      expect(quest(world([tx(day(10))]), MONTH_DAY, 'beat-last-month').lastDone).toBe(false);
      const noLimit = world(
        [tx(day(10, '2026-11'), { amountCents: 20000 }), tx(day(10))],
        [unlimited],
      );
      expect(quest(noLimit, MONTH_DAY, 'beat-last-month').lastDone).toBe(false);
    });
  });

  describe('days-on-pace', () => {
    // The span of use runs from day 1 to day 25, so days 1 to 25 can be kept.
    const base = [tx(day(1)), tx(day(25))];
    const over = (count: number) =>
      buys(
        Array.from({ length: count }, (_, i) => 2 + i),
        5000,
      );
    it('is earned with 20 kept days, not necessarily in a row', () => {
      expect(quest(world([...base, ...over(5)]), MONTH_DAY, 'days-on-pace')).toMatchObject({
        lastDone: true,
        earnedKey: 'days-on-pace:2026-12',
      });
    });
    it('is not earned with 19 kept days', () => {
      expect(quest(world([...base, ...over(6)]), MONTH_DAY, 'days-on-pace').lastDone).toBe(false);
    });
    it('shows live progress in the running month', () => {
      expect(quest(world(base), '2026-12-10', 'days-on-pace')).toMatchObject({
        current: 9,
        target: 20,
      });
    });
    it('is not earned without bookings', () => {
      expect(quest(world([]), MONTH_DAY, 'days-on-pace').lastDone).toBe(false);
    });
  });

  describe('pocket-pro', () => {
    const pocket = (spends: number[]): StoreData => ({
      ...world([]),
      pocketMoney: [{ id: 'a', name: 'Anna', amountCents: 2000 }],
      pocketSpends: spends.map((amountCents, i) => ({
        id: String(i),
        amountCents,
        date: day(5),
        pocketId: 'a',
        note: '',
      })),
    });
    it('is earned when nobody is below zero at the end of the month', () => {
      expect(quest(pocket([1500]), MONTH_DAY, 'pocket-pro')).toMatchObject({
        lastDone: true,
        earnedKey: 'pocket-pro:2026-12',
      });
    });
    it('is not earned when one person is below zero', () => {
      const d = pocket([]);
      d.pocketMoney = [
        { id: 'a', name: 'Anna', amountCents: 2000 },
        { id: 'b', name: 'Ben', amountCents: 1000 },
      ];
      d.pocketSpends = [
        { id: '1', amountCents: 1500, date: day(5), pocketId: 'a', note: '' },
        { id: '2', amountCents: 1001, date: day(6), pocketId: 'b', note: '' },
      ];
      expect(quest(d, MONTH_DAY, 'pocket-pro').lastDone).toBe(false);
    });
    it('is unavailable without pocket money or without a spend', () => {
      expect(quest(pocket([]), MONTH_DAY, 'pocket-pro').lastDone).toBe(false);
      const none = { ...pocket([100]), pocketMoney: [] };
      expect(quest(none, MONTH_DAY, 'pocket-pro').lastDone).toBe(false);
    });
    it('cannot judge months before the carry history starts', () => {
      const definition = QUESTS.find((q) => q.id === 'pocket-pro')!;
      const november = { key: '2026-11', start: '2026-11-01', end: '2026-11-30' };
      const d = pocket([]);
      d.pocketSpends = [{ id: 'x', amountCents: 100, date: '2026-11-05', pocketId: 'a', note: '' }];
      expect(definition.progress(d, MONTH_DAY, november).current).toBe(0);
    });
  });
});

describe('long-term quests', () => {
  describe('hat-trick', () => {
    const boss = (month: string, defeated: boolean): PastBoss => ({
      month,
      name: 'x',
      maxHp: 10,
      defeated,
      rewardItem: 'crown',
    });
    const withBosses = (...bosses: PastBoss[]) => {
      const d = world([]);
      d.game.pastBosses = bosses;
      return d;
    };
    it('is earned with 3 defeated bosses in consecutive months', () => {
      const d = withBosses(boss('2027-01', true), boss('2027-02', true), boss('2027-03', true));
      expect(quest(d, '2027-04-10', 'hat-trick')).toMatchObject({
        done: true,
        earnedKey: 'hat-trick',
      });
    });
    it('is broken by a lost boss or a missing month', () => {
      const lost = withBosses(
        boss('2027-01', true),
        boss('2027-02', false),
        boss('2027-03', true),
        boss('2027-04', true),
      );
      expect(quest(lost, '2027-05-10', 'hat-trick')).toMatchObject({ current: 2, done: false });
      const gap = withBosses(boss('2027-01', true), boss('2027-02', true), boss('2027-04', true));
      expect(quest(gap, '2027-05-10', 'hat-trick').current).toBe(2);
    });
    it('is open without any boss', () => {
      expect(quest(world([]), '2027-05-10', 'hat-trick').current).toBe(0);
    });
  });

  describe('comeback', () => {
    // The pace is 10 € a day; a 50 € day breaks it.
    const days = (list: Array<[number, number]>) =>
      list.map(([d, amountCents]) => tx(day(d), { amountCents }));
    it('is earned with 3 kept days after a broken streak of 3', () => {
      const d = world(
        days([
          [1, 100],
          [2, 100],
          [3, 100],
          [4, 5000],
          [5, 100],
          [6, 100],
          [7, 100],
          [8, 100],
        ]),
      );
      expect(quest(d, '2026-12-10', 'comeback')).toMatchObject({
        done: true,
        earnedKey: 'comeback',
      });
    });
    it('shows progress after the break', () => {
      const d = world(
        days([
          [1, 100],
          [2, 100],
          [3, 100],
          [4, 5000],
          [5, 100],
          [6, 100],
        ]),
      );
      expect(quest(d, '2026-12-10', 'comeback')).toMatchObject({
        current: 2,
        target: 3,
        done: false,
      });
    });
    it('needs a streak of 3 before the break', () => {
      const d = world(
        days([
          [1, 100],
          [2, 100],
          [3, 5000],
          [4, 100],
          [5, 100],
          [6, 100],
          [7, 100],
        ]),
      );
      expect(quest(d, '2026-12-10', 'comeback').current).toBe(0);
    });
    it('is open without bookings', () => {
      expect(quest(world([]), '2026-12-10', 'comeback').current).toBe(0);
    });
  });
});

describe('paying quests', () => {
  const calm = [tx(day(1)), tx(day(14)), ...buys([7, 8, 9, 10, 11])];
  it('pays a renewing quest once per period and records the period key', () => {
    const d = world(calm);
    const first = reconcileGame(d, WEEK_DAY);
    expect(first.game.completedQuests).toContain('calm-days:2026-W50');
    expect(first.events).toContainEqual(
      expect.objectContaining({ kind: 'quest', id: 'calm-days', rewardGold: 40 }),
    );
    const again = reconcileGame({ ...d, game: first.game }, '2026-12-17');
    expect(again.events.filter((e) => e.kind === 'quest' && e.id === 'calm-days')).toEqual([]);
    expect(again.game.completedQuests.filter((k) => k === 'calm-days:2026-W50')).toHaveLength(1);
  });
  it('keeps old plain ids working and leaves XP and quests untouched', () => {
    const d = world([]);
    d.game = { ...d.game, xp: 500, level: 6, completedQuests: ['log-5-days', 'dining-limit'] };
    const { game } = reconcileGame(d, WEEK_DAY);
    expect(game.xp).toBe(500);
    expect(game.level).toBe(6);
    expect(game.completedQuests).toEqual(['log-5-days', 'dining-limit']);
  });
});

describe('no free XP for history or idle use', () => {
  it('does not pay hat-trick or comeback for history before the release', () => {
    const boss = (month: string): PastBoss => ({
      month,
      name: 'x',
      maxHp: 10,
      defeated: true,
      rewardItem: 'crown',
    });
    const d = world([]);
    d.game.pastBosses = [boss('2026-08'), boss('2026-09'), boss('2026-10')];
    expect(quest(d, WEEK_DAY, 'hat-trick').earnedKey).toBeNull();
    const old = world([
      ...[1, 2, 3, 5, 6, 7].map((n) => tx(day(n, '2026-10'), { amountCents: 100 })),
      tx(day(4, '2026-10'), { amountCents: 5000 }),
    ]);
    expect(quest(old, '2026-11-20', 'comeback').earnedKey).toBeNull();
  });
  it('does not pay early-warning or perfect-month to an idle or recurring-only user', () => {
    const idle = world([tx('2026-10-01')]);
    expect(quest(idle, WEEK_DAY, 'early-warning').earnedKey).toBeNull();
    const recurring = world([tx(day(5), { source: 'recurring' })]);
    expect(quest(recurring, MONTH_DAY, 'perfect-month').earnedKey).toBeNull();
    expect(quest(recurring, MONTH_DAY, 'beat-last-month').earnedKey).toBeNull();
  });
});

import { Category, StoreData, Transaction } from '../data/model';
import { emptyData } from '../data/store';
import { closestToDone, QuestPeriod, questSections, QuestStatus, questStatuses } from './quests';

let n = 0;
const tx = (date: string, over: Partial<Transaction> = {}): Transaction => ({
  id: String(n++),
  amountCents: 1000,
  categoryId: 'dining',
  date,
  note: '',
  source: 'manual',
  ...over,
});
const dining = (limit: number | null): Category => ({
  id: 'dining',
  name: 'Dining',
  icon: '食',
  color: '#fff',
  monthlyLimitCents: limit,
});
const data = (transactions: Transaction[], categories: Category[] = [dining(5000)]): StoreData => ({
  ...emptyData(),
  categories,
  transactions,
});
const quest = (d: StoreData, today: string, id: string) =>
  questStatuses(d, today).find((q) => q.id === id)!;

describe('quests', () => {
  it('starts with all quests open on an empty store', () => {
    for (const q of questStatuses(emptyData(), '2026-11-26')) {
      expect(q.done).toBe(false);
      expect(q.current).toBe(0);
    }
  });

  describe('log-5-days', () => {
    // Variable limit 50 € in a 30-day month, so a day over 1 € is over the pace.
    const days = ['2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25'];
    const first = tx('2026-11-20', { amountCents: 100 });
    const last = tx('2026-11-25', { amountCents: 100 });
    it('counts days within the pace, with or without a booking, up to 5', () => {
      expect(quest(data([first, last]), '2026-11-23', 'log-5-days')).toMatchObject({
        current: 3,
        done: false,
      });
      expect(quest(data([first, last]), '2026-11-26', 'log-5-days')).toMatchObject({
        current: 5,
        done: true,
      });
      expect(days).toHaveLength(5);
    });
    it('is broken by a day over the pace', () => {
      const over = tx('2026-11-23', { amountCents: 5000 });
      expect(quest(data([first, over, last]), '2026-11-26', 'log-5-days').done).toBe(false);
    });
    it('is not earned by many bookings alone', () => {
      const lots = days.map((d) => tx(d, { amountCents: 5000, source: 'import' }));
      expect(quest(data(lots), '2026-11-26', 'log-5-days').done).toBe(false);
    });
  });

  describe('dining-limit', () => {
    it('is unavailable without a Dining limit', () => {
      expect(quest(data([], [dining(null)]), '2026-11-26', 'dining-limit')).toMatchObject({
        current: 0,
        done: false,
      });
      expect(quest(data([], []), '2026-11-26', 'dining-limit').current).toBe(0);
    });
    it('counts elapsed days while under the limit and completes on the last day', () => {
      const d = data([tx('2026-11-05', { amountCents: 5000 })]);
      expect(quest(d, '2026-11-26', 'dining-limit')).toMatchObject({
        current: 26,
        target: 30,
        done: false,
      });
      expect(quest(d, '2026-11-30', 'dining-limit').done).toBe(true);
    });
    it('counts only the dining part of a split transaction', () => {
      const split = tx('2026-11-05', {
        amountCents: 9000,
        categoryId: 'groceries',
        splits: [
          { categoryId: 'groceries', amountCents: 5000 },
          { categoryId: 'dining', amountCents: 4000 },
        ],
      });
      expect(quest(data([split]), '2026-11-26', 'dining-limit').current).toBe(26);
      const over = {
        ...split,
        splits: [
          { categoryId: 'groceries', amountCents: 3999 },
          { categoryId: 'dining', amountCents: 5001 },
        ],
      };
      expect(quest(data([over]), '2026-11-26', 'dining-limit').current).toBe(0);
    });
    it('resets to 0 once over the limit', () => {
      const d = data([tx('2026-11-05', { amountCents: 5001 })]);
      expect(quest(d, '2026-11-26', 'dining-limit').current).toBe(0);
    });
    it('completes from a previous month that stayed under the limit', () => {
      const d = data([
        tx('2026-10-05', { amountCents: 4000 }),
        tx('2026-11-05', { amountCents: 9000 }),
      ]);
      expect(quest(d, '2026-11-02', 'dining-limit').done).toBe(true);
    });
    it('does not count an empty previous month', () => {
      expect(quest(data([tx('2026-11-05')]), '2026-11-02', 'dining-limit').done).toBe(false);
    });
  });

  describe('no-spend-weekend', () => {
    const before = tx('2026-11-10');
    it('counts weekend days without spending once late bookings could have arrived', () => {
      expect(quest(data([before]), '2026-11-23', 'no-spend-weekend').current).toBe(0);
      expect(quest(data([before]), '2026-11-24', 'no-spend-weekend').current).toBe(1);
      expect(quest(data([before]), '2026-11-25', 'no-spend-weekend')).toMatchObject({
        current: 2,
        done: true,
      });
    });
    it('fails when anything was spent on the weekend', () => {
      expect(
        quest(data([before, tx('2026-11-22')]), '2026-11-26', 'no-spend-weekend').current,
      ).toBe(0);
    });
    it('ignores recurring bookings and fixed costs on the weekend', () => {
      const rent: Category = { ...dining(5000), id: 'rent', name: 'Rent', variable: false };
      const d = data(
        [
          before,
          tx('2026-11-22', { source: 'recurring' }),
          tx('2026-11-21', { categoryId: 'rent' }),
        ],
        [dining(5000), rent],
      );
      expect(quest(d, '2026-11-26', 'no-spend-weekend').done).toBe(true);
    });
    it('needs an earlier expense so a new install does not complete it', () => {
      expect(quest(data([]), '2026-11-26', 'no-spend-weekend').done).toBe(false);
    });
    it('looks at the latest weekend on weekdays and on Saturday', () => {
      expect(quest(data([before]), '2026-11-27', 'no-spend-weekend').done).toBe(true);
      expect(quest(data([before]), '2026-11-28', 'no-spend-weekend').current).toBe(0);
    });
  });

  it('keeps a completed quest done at full progress', () => {
    const d = data([]);
    d.game.completedQuests = ['log-5-days'];
    expect(quest(d, '2026-11-26', 'log-5-days')).toMatchObject({
      current: 5,
      target: 5,
      done: true,
    });
  });
});

describe('questSections and closestToDone', () => {
  const mk = (id: string, current: number, target: number, period?: QuestPeriod): QuestStatus =>
    ({ id, period, current, target, done: current >= target }) as QuestStatus;

  it('sorts open quests by progress, puts done apart and groups by period', () => {
    const sections = questSections([
      mk('a', 1, 5),
      mk('b', 4, 5),
      mk('c', 5, 5),
      mk('w', 1, 2, 'weekly'),
    ]);
    expect(sections.map((s) => s.period)).toEqual(['weekly', 'once']);
    expect(sections[1].open.map((q) => q.id)).toEqual(['b', 'a']);
    expect(sections[1].done.map((q) => q.id)).toEqual(['c']);
  });

  it('picks the open quest closest to done, none without progress', () => {
    expect(closestToDone([mk('a', 1, 5), mk('b', 4, 5), mk('c', 5, 5)])?.id).toBe('b');
    expect(closestToDone([mk('a', 0, 5)])).toBeNull();
  });
});

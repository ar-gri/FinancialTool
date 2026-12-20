import { StoreData } from '../data/model';
import { emptyData, emptyGameState } from '../data/store';
import { goldBalance, migrateGame } from './gold';
import { reconcileGame } from './reconcile';

const food = { id: 'rent', name: 'Food', icon: 'x', color: '#fff', monthlyLimitCents: 300000 };
const booking = (date: string) => ({
  id: date,
  amountCents: 100,
  categoryId: 'rent',
  date,
  note: '',
  source: 'manual' as const,
});

/** A save from before gold: no gold fields, a finished goal and a 14-day streak on 2026-03-15. */
function legacySave(): StoreData {
  const { goldBase: _b, goldEarned: _e, boughtItems: _i, goldPaid: _p, ...old } = emptyGameState();
  return {
    ...emptyData(),
    categories: [food],
    transactions: [booking('2026-03-01'), booking('2026-03-14')],
    goals: [{ id: 'g1', name: 'Trip', targetCents: 10000, targetDate: null }],
    savingsTransfers: [{ id: 't1', goalId: 'g1', amountCents: 10000, date: '2026-03-01' }],
    game: { ...old, xp: 1000 },
  } as unknown as StoreData;
}

describe('migrateGame', () => {
  it('keeps the level items (#74) an old save reached by level', () => {
    const data = legacySave();
    const at = (level: number) =>
      migrateGame(emptyGameState(), { ...data, game: { ...data.game, level } }, '2026-03-15');
    expect(at(2).ownedItems).toEqual([]);
    expect(at(3).ownedItems).toEqual(['hachimaki']);
    expect(at(10).ownedItems).toEqual(['hachimaki', 'bowtie']);
  });

  it('starts an old save with half its XP as gold, kept apart in goldBase', () => {
    const game = migrateGame(emptyGameState(), legacySave(), '2026-03-15');
    expect(game).toMatchObject({ goldBase: 500, goldEarned: 500, boughtItems: [] });
    expect(goldBalance(game)).toBe(500);
  });

  it('marks finished goals and reached streak milestones as paid for 0 gold', () => {
    const game = migrateGame(emptyGameState(), legacySave(), '2026-03-15');
    expect(game.goldPaid).toEqual({
      'goal:g1': 0,
      'streak:2026-03-01:7': 0,
      'streak:2026-03-01:14': 0,
    });
  });

  it('therefore pays no windfall for that history afterwards', () => {
    const data = legacySave();
    data.game = migrateGame(emptyGameState(), data, '2026-03-15');
    const { game, events } = reconcileGame(data, '2026-03-15');
    expect(
      events.filter((e) => e.kind === 'goal-completed' || e.kind === 'streak-milestone'),
    ).toEqual([]);
    expect(game.goldEarned).toBe(500 + questGold(game.goldPaid));
  });

  it('keeps the payout log of a save that already has one', () => {
    const data = legacySave();
    data.game = { ...data.game, goldBase: 5, goldEarned: 5, goldPaid: { 'quest:x': 0 } };
    expect(migrateGame(emptyGameState(), data, '2026-03-15').goldPaid).toEqual({ 'quest:x': 0 });
  });
});

const questGold = (paid: Record<string, number>): number =>
  Object.entries(paid)
    .filter(([key]) => key.startsWith('quest:'))
    .reduce((sum, [, amount]) => sum + amount, 0);

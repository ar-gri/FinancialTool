import { GameState, StoreData } from '../data/model';
import { emptyData, emptyGameState } from '../data/store';
import { BOSS_REWARDS } from './boss';
import { toggleEquipped, WARDROBE_ITEMS, wearingSummary } from './items';

function game(owned: string[], equipped: Partial<GameState['equipped']> = {}): GameState {
  return {
    ...emptyGameState(),
    ownedItems: owned,
    equipped: { head: null, face: null, neck: null, ...equipped },
  };
}

describe('toggleEquipped', () => {
  it('equips an owned item into its slot', () => {
    const next = toggleEquipped(game(['glasses']), 'glasses');
    expect(next.equipped).toEqual({ head: null, face: 'glasses', neck: null });
  });

  it('unequips an item that is already worn', () => {
    const next = toggleEquipped(game(['kasa'], { head: 'kasa' }), 'kasa');
    expect(next.equipped.head).toBeNull();
  });

  it('replaces the item in an occupied slot and leaves other slots alone', () => {
    const start = game(['hachimaki', 'kasa', 'scarf'], { head: 'hachimaki', neck: 'scarf' });
    const next = toggleEquipped(start, 'kasa');
    expect(next.equipped).toEqual({ head: 'kasa', face: null, neck: 'scarf' });
  });

  it('returns the same object for a locked or unknown id', () => {
    const start = game(['hachimaki']);
    expect(toggleEquipped(start, 'crown')).toBe(start);
    expect(toggleEquipped(start, 'nope')).toBe(start);
  });
});

describe('wearingSummary', () => {
  it('lists worn items in slot order', () => {
    expect(wearingSummary({ head: 'hachimaki', face: 'glasses', neck: null })).toBe(
      'Wearing Hachimaki, Round glasses',
    );
  });

  it('says nothing when the slots are empty', () => {
    expect(wearingSummary({ head: null, face: null, neck: null })).toBe('Wearing nothing');
  });

  it('lists a worn body item last', () => {
    expect(wearingSummary({ head: 'hachimaki', face: null, neck: null, body: 'xmas-hoodie' })).toBe(
      'Wearing Hachimaki, Christmas dachshund hoodie',
    );
  });

  it('skips ids that are not in the catalog', () => {
    expect(wearingSummary({ head: 'unknown', face: null, neck: 'bowtie' })).toBe(
      'Wearing Red bow tie',
    );
  });
});

describe('WARDROBE_ITEMS', () => {
  it('contains every boss reward', () => {
    for (const id of BOSS_REWARDS) expect(WARDROBE_ITEMS.some((i) => i.id === id)).toBe(true);
  });

  it('has thirteen items with unique ids', () => {
    expect(new Set(WARDROBE_ITEMS.map((i) => i.id)).size).toBe(13);
  });

  const rule = (id: string) => WARDROBE_ITEMS.find((i) => i.id === id)!.unlocked!;
  const tx = (date: string) => ({
    id: date,
    amountCents: 100,
    categoryId: 'rent',
    date,
    note: '',
    source: 'manual' as const,
  });
  const withTx = (dates: string[], badges: string[] = []): StoreData => {
    const data = emptyData();
    return {
      ...data,
      transactions: dates.map(tx),
      game: { ...data.game, badges },
    };
  };

  it('unlocks the Christmas hoodie with an expense dated in December, in any year', () => {
    expect(rule('xmas-hoodie')(withTx(['2026-11-30']), '2026-12-02')).toBe(false);
    expect(rule('xmas-hoodie')(withTx(['2025-12-24']), '2026-12-02')).toBe(true);
  });

  it('unlocks the party hat with 25 imported items the user categorized', () => {
    const mine = (n: number, flag = true) =>
      Array.from({ length: n }, (_, i) => ({
        ...tx(`2026-01-${i}`),
        source: 'import' as const,
        categorizedByUser: flag,
      }));
    const data = (transactions: ReturnType<typeof mine>) => ({ ...withTx([]), transactions });
    expect(rule('partyhat')(data(mine(24)), '2026-12-02')).toBe(false);
    expect(rule('partyhat')(data(mine(50, false)), '2026-12-02')).toBe(false);
    expect(rule('partyhat')(data(mine(25)), '2026-12-02')).toBe(true);
  });

  it('unlocks the kasa and the sunglasses with a 7 and 14-day streak', () => {
    const data = {
      ...withTx(['2026-03-01', '2026-03-14']),
      categories: [
        { id: 'rent', name: 'Food', icon: 'x', color: '#fff', monthlyLimitCents: 300000 },
      ],
    };
    expect(rule('kasa')(data, '2026-03-07')).toBe(false);
    expect(rule('kasa')(data, '2026-03-08')).toBe(true);
    expect(rule('sunglasses')(data, '2026-03-14')).toBe(false);
    expect(rule('sunglasses')(data, '2026-03-15')).toBe(true);
  });

  it('unlocks the hachimaki at level 3 and the bow tie at level 10 (#74)', () => {
    const atLevel = (level: number) => {
      const data = withTx([]);
      return { ...data, game: { ...data.game, level } };
    };
    expect(rule('hachimaki')(atLevel(2), '2026-12-02')).toBe(false);
    expect(rule('hachimaki')(atLevel(3), '2026-12-02')).toBe(true);
    expect(rule('hachimaki')(atLevel(5), '2026-12-02')).toBe(true);
    expect(rule('bowtie')(atLevel(9), '2026-12-02')).toBe(false);
    expect(rule('bowtie')(atLevel(10), '2026-12-02')).toBe(true);
  });

  it('unlocks the medal with the budget keeper badge', () => {
    expect(rule('medal')(withTx([]), '2026-12-02')).toBe(false);
    expect(rule('medal')(withTx([], ['budget-keeper']), '2026-12-02')).toBe(true);
  });
});

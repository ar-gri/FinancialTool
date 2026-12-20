import { GameState } from '../data/model';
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

  it('gives every non-boss item a price and no boss reward a price', () => {
    for (const item of WARDROBE_ITEMS) {
      const isBossReward = BOSS_REWARDS.includes(item.id);
      expect(item.price === undefined).toBe(isBossReward);
    }
  });
});

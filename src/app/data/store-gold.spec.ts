import { TestBed } from '@angular/core/testing';
import { goldBalance } from '../game/gold';
import { GameState, StoreData } from './model';
import { STORAGE } from './storage';
import { emptyData, Store } from './store';

async function setup(game: Partial<GameState> = {}, rawGame?: unknown) {
  const base = emptyData();
  const stored = (
    rawGame ? { ...base, game: rawGame } : { ...base, game: { ...base.game, ...game } }
  ) as StoreData;
  TestBed.configureTestingModule({
    providers: [
      {
        provide: STORAGE,
        useValue: { load: () => Promise.resolve(stored), save: () => Promise.resolve() },
      },
    ],
  });
  const store = TestBed.inject(Store);
  await store.init();
  return store;
}

describe('Store.buyItem', () => {
  it('pays the price, owns the item and remembers the purchase', async () => {
    const store = await setup({ goldEarned: 200 });
    expect(store.buyItem('hachimaki')).toBe(true);
    expect(store.game().ownedItems).toEqual(['hachimaki']);
    expect(store.game().boughtItems).toEqual(['hachimaki']);
    expect(goldBalance(store.game())).toBe(50);
  });

  it('refuses when the gold does not cover the price', async () => {
    const store = await setup({ goldEarned: 149 });
    expect(store.buyItem('hachimaki')).toBe(false);
    expect(store.game().ownedItems).toEqual([]);
  });

  it('refuses an item that is already owned, so it is never paid twice', async () => {
    const store = await setup({ goldEarned: 1000 });
    store.buyItem('hachimaki');
    expect(store.buyItem('hachimaki')).toBe(false);
    expect(goldBalance(store.game())).toBe(850);
  });

  it('refuses boss-only and unknown items however much gold there is', async () => {
    const store = await setup({ goldEarned: 100000 });
    expect(store.buyItem('crown')).toBe(false);
    expect(store.buyItem('nope')).toBe(false);
    expect(store.game().ownedItems).toEqual([]);
  });

  it('does not charge for items owned from before gold existed', async () => {
    const store = await setup({ goldEarned: 100, ownedItems: ['scarf', 'crown'] });
    expect(goldBalance(store.game())).toBe(100);
  });
});

describe('game state migration', () => {
  const oldGame = {
    xp: 1241,
    level: 9,
    streakDays: 3,
    completedQuests: [],
    badges: [],
    ownedItems: ['hachimaki', 'crown'],
    equipped: { head: 'hachimaki', face: null, neck: null },
    boss: null,
  };

  it('turns half the old XP into gold and keeps owned items and the frozen xp and level', async () => {
    const store = await setup({}, oldGame);
    expect(store.game()).toMatchObject({
      goldEarned: 620,
      boughtItems: [],
      goldBase: 620,
      goldPaid: {},
      xp: 1241,
      level: 9,
      ownedItems: ['hachimaki', 'crown'],
    });
    expect(goldBalance(store.game())).toBe(620);
  });

  it('keeps the gold of a save that already has it', async () => {
    const store = await setup({}, { ...oldGame, goldEarned: 7 });
    expect(store.game().goldEarned).toBe(7);
  });
});

describe('Store.payReflectionGold', () => {
  it('pays once per month and raises the balance right away', async () => {
    const store = await setup({});
    expect(store.payReflectionGold('2026-11')).toBe(50);
    expect(store.payReflectionGold('2026-11')).toBe(0);
    expect(store.payReflectionGold('2026-12')).toBe(50);
    expect(store.game().goldEarned).toBe(100);
    expect(store.game().goldPaid).toEqual({ 'reflection:2026-11': 50, 'reflection:2026-12': 50 });
  });
});

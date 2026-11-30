import { TestBed } from '@angular/core/testing';
import { StoreData, Transaction } from '../data/model';
import { defaultCategories, SEED_ENABLED } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { GameEvents } from '../mascot/game-events';
import { Game, NOW } from './game';
import { reconcileGame } from './reconcile';

let n = 0;
const tx = (date: string, over: Partial<Transaction> = {}): Transaction => ({
  id: String(n++),
  amountCents: 100,
  categoryId: 'rent',
  date,
  note: '',
  source: 'manual',
  ...over,
});

describe('reconcileGame', () => {
  it('changes nothing on an empty store and returns the same game object', () => {
    const data = emptyData();
    const { game, events } = reconcileGame(data, '2026-11-26');
    expect(game).toBe(data.game);
    expect(events).toEqual([]);
  });

  it('unlocks First log and refreshes the streak', () => {
    const data = { ...emptyData(), transactions: [tx('2026-11-25'), tx('2026-11-26')] };
    const { game, events } = reconcileGame(data, '2026-11-26');
    expect(game.streakDays).toBe(2);
    expect(game.badges).toEqual(['first-log']);
    expect(events).toEqual([{ kind: 'badge', name: 'First log' }]);
  });

  it('pays a quest reward once and levels up', () => {
    const days = ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'];
    const data: StoreData = { ...emptyData(), transactions: days.map((d) => tx(d)) };
    data.game.xp = 50;
    const first = reconcileGame(data, '2026-11-26');
    expect(first.game.xp).toBe(100);
    expect(first.game.level).toBe(3);
    expect(first.game.completedQuests).toEqual(['log-5-days']);
    expect(first.events).toContainEqual({ kind: 'quest', name: 'Five in a row', rewardXp: 50 });
    expect(first.events).toContainEqual({ kind: 'level-up', level: 3 });

    const second = reconcileGame({ ...data, game: first.game }, '2026-11-26');
    expect(second.game).toBe(first.game);
    expect(second.events).toEqual([]);
  });
});

describe('Game', () => {
  function setup(stored: StoreData) {
    const bridge: StorageBridge = {
      seed: false,
      load: () => Promise.resolve(stored),
      save: () => Promise.resolve(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: STORAGE, useValue: bridge },
        { provide: SEED_ENABLED, useValue: false },
        { provide: NOW, useValue: () => new Date('2026-11-26T12:00:00') },
      ],
    });
    TestBed.inject(Game);
    const events = TestBed.inject(GameEvents);
    return { store: TestBed.inject(Store), game: { message: () => events.latest()?.text ?? '' } };
  }

  const add = (store: Store) =>
    store.addTransaction({ amountCents: 500, categoryId: 'rent', date: '2026-11-26', note: '' });

  it('stays silent on load and announces XP and a badge for a new expense', async () => {
    const { store, game } = setup({ ...emptyData(), categories: defaultCategories() });
    await store.init();
    TestBed.tick();
    expect(game.message()).toBe('');

    add(store);
    TestBed.tick();
    expect(game.message()).toBe('+10 XP Badge unlocked: First log');
    expect(store.game()).toMatchObject({ xp: 10, streakDays: 1, badges: ['first-log'] });
  });

  it('does not repeat the XP line when the reconcile write follows', async () => {
    const { store, game } = setup({ ...emptyData(), categories: defaultCategories() });
    await store.init();
    TestBed.tick();
    add(store);
    TestBed.tick();
    TestBed.tick();
    expect(game.message().match(/XP/g)).toHaveLength(1);
  });

  it('announces a level-up caused by expense XP once', async () => {
    const stored = { ...emptyData(), categories: defaultCategories() };
    stored.game = { ...stored.game, xp: 1450, level: 9 };
    const { store, game } = setup(stored);
    await store.init();
    TestBed.tick();
    add(store);
    TestBed.tick();
    expect(game.message().match(/Level up! You are now level 10\./g)).toHaveLength(1);
  });
});

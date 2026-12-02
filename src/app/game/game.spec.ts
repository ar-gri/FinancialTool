import { TestBed } from '@angular/core/testing';
import { StoreData, Transaction } from '../data/model';
import { defaultCategories } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { GameEvents } from '../mascot/game-events';
import { de } from '../i18n/de';
import { TextKey } from '../i18n/en';
import { interpolate } from '../i18n/translate';
import { describeEvent, Game, NOW } from './game';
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
    expect(events).toEqual([{ kind: 'badge', id: 'first-log', name: 'First log' }]);
  });

  it('pays a quest reward once and levels up', () => {
    const days = ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'];
    const data: StoreData = { ...emptyData(), transactions: days.map((d) => tx(d)) };
    data.game.xp = 50;
    const first = reconcileGame(data, '2026-11-26');
    expect(first.game.xp).toBe(100);
    expect(first.game.level).toBe(3);
    expect(first.game.completedQuests).toEqual(['log-5-days']);
    expect(first.events).toContainEqual({
      kind: 'quest',
      id: 'log-5-days',
      name: 'Five in a row',
      rewardXp: 50,
    });
    expect(first.events).toContainEqual({ kind: 'level-up', level: 3 });

    const second = reconcileGame({ ...data, game: first.game }, '2026-11-26');
    expect(second.game).toBe(first.game);
    expect(second.events).toEqual([]);
  });
});

describe('reconcileGame boss', () => {
  const withBudget = (budgetCents: number): StoreData => {
    const d = emptyData();
    d.categories = [
      { id: 'rent', name: 'Rent', icon: 'x', color: '#000', monthlyLimitCents: budgetCents },
    ];
    return d;
  };

  it('starts no boss without a budget', () => {
    const data = emptyData();
    expect(reconcileGame(data, '2026-11-10').game).toBe(data.game);
  });

  it('starts the boss of the month with HP from the budget and settles it', () => {
    const data = withBudget(240000);
    const { game } = reconcileGame(data, '2026-11-01');
    expect(game.boss).toEqual({
      month: '2026-11',
      name: 'Waste Oni',
      maxHp: 600,
      hp: 600,
      rewardItem: 'bell',
      startedOn: '2026-11-01',
    });
    // 4 finished days at 80 € per day, nothing spent.
    const later = reconcileGame({ ...data, game }, '2026-11-05').game;
    expect(later.boss?.hp).toBe(600 - 4 * 80);
    expect(reconcileGame({ ...data, game: later }, '2026-11-05').game).toBe(later);
  });

  it('starts a late boss without damage from days before it existed', () => {
    const { game } = reconcileGame(withBudget(240000), '2026-11-20');
    expect(game.boss).toMatchObject({ hp: 600, startedOn: '2026-11-20' });
    expect(game.boss?.defeated).toBeFalsy();
  });

  it('defeats the boss once, owns the reward and keeps it defeated', () => {
    const data = withBudget(40000);
    data.savingsTransfers = [{ id: 's', amountCents: 50000, date: '2026-11-03' }];
    const first = reconcileGame(data, '2026-11-04');
    expect(first.game.boss).toMatchObject({ hp: 0, defeated: true });
    expect(first.game.ownedItems).toEqual(['bell']);
    expect(first.events).toContainEqual({
      kind: 'boss-defeated',
      name: 'Waste Oni',
      rewardItem: 'bell',
    });
    const withoutTransfer = { ...data, game: first.game, savingsTransfers: [] };
    const second = reconcileGame(withoutTransfer, '2026-11-05');
    expect(second.game).toBe(first.game);
    expect(second.events).toEqual([]);
  });

  it('does not own the reward twice when the item is already owned', () => {
    const data = withBudget(40000);
    data.game.ownedItems = ['bell'];
    data.savingsTransfers = [{ id: 's', amountCents: 50000, date: '2026-11-03' }];
    expect(reconcileGame(data, '2026-11-04').game.ownedItems).toEqual(['bell']);
  });

  it('archives an undefeated boss once at month rollover and starts the next', () => {
    const data = withBudget(240000);
    data.game.boss = {
      month: '2026-10',
      name: 'Waste Oni',
      maxHp: 600,
      hp: 300,
      rewardItem: 'mask',
    };
    data.transactions = Array.from({ length: 31 }, (_, i) =>
      tx(`2026-10-${String(i + 1).padStart(2, '0')}`, { amountCents: 100000000 }),
    );
    const { game } = reconcileGame(data, '2026-11-02');
    expect(game.pastBosses).toEqual([
      { month: '2026-10', name: 'Waste Oni', maxHp: 600, defeated: false, rewardItem: 'mask' },
    ]);
    expect(game.boss?.month).toBe('2026-11');
    const again = reconcileGame({ ...data, game }, '2026-11-02').game;
    expect(again.pastBosses).toHaveLength(1);
  });

  it('settles a boss defeated in its last days when the app opens next month', () => {
    const data = withBudget(40000);
    data.game.boss = {
      month: '2026-10',
      name: 'Waste Oni',
      maxHp: 100,
      hp: 20,
      rewardItem: 'mask',
    };
    data.savingsTransfers = [{ id: 's', amountCents: 50000, date: '2026-10-31' }];
    const { game } = reconcileGame(data, '2026-11-02');
    expect(game.pastBosses?.[0]).toMatchObject({ month: '2026-10', defeated: true });
    expect(game.ownedItems).toEqual(['mask']);
  });
});

describe('Game', () => {
  function setup(stored: StoreData) {
    const bridge: StorageBridge = {
      load: () => Promise.resolve(stored),
      save: () => Promise.resolve(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: STORAGE, useValue: bridge },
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

describe('reconcileGame items', () => {
  it('owns the Christmas hoodie once an expense falls in December and announces it once', () => {
    const data = { ...emptyData(), transactions: [tx('2026-12-01')] };
    const first = reconcileGame(data, '2026-12-02');
    expect(first.game.ownedItems).toContain('xmas-hoodie');
    expect(first.events).toContainEqual({ kind: 'item-unlocked', id: 'xmas-hoodie' });

    const second = reconcileGame({ ...data, game: first.game }, '2027-01-05');
    expect(second.game.ownedItems).toContain('xmas-hoodie');
    expect(second.events.filter((e) => e.kind === 'item-unlocked')).toEqual([]);
  });
});

describe('describeEvent', () => {
  const t = (key: TextKey, params?: Record<string, string | number>) =>
    interpolate(de[key], params);

  it('defaults to English', () => {
    expect(describeEvent({ kind: 'level-up', level: 4 })).toBe('Level up! You are now level 4.');
    expect(
      describeEvent({ kind: 'quest', id: 'log-5-days', name: 'Five in a row', rewardXp: 50 }),
    ).toBe('Quest done: Five in a row (+50 XP)');
  });

  it('writes German lines with translated quest, badge and item names', () => {
    expect(describeEvent({ kind: 'level-up', level: 4 }, t)).toBe(
      'Level-up! Du bist jetzt Level 4.',
    );
    expect(
      describeEvent({ kind: 'quest', id: 'log-5-days', name: 'Five in a row', rewardXp: 50 }, t),
    ).toBe('Quest geschafft: Fünf am Stück (+50 XP)');
    expect(describeEvent({ kind: 'badge', id: 'first-log', name: 'First log' }, t)).toContain(
      'Abzeichen freigeschaltet: ',
    );
    expect(
      describeEvent({ kind: 'boss-defeated', name: 'Waste Oni', rewardItem: 'crown' }, t),
    ).toBe('Waste Oni besiegt! Freigeschaltet: Goldkrone');
    expect(describeEvent({ kind: 'item-unlocked', id: 'xmas-hoodie' }, t)).toBe(
      'Neues Kleidungsstück freigeschaltet: Weihnachts-Dackel-Hoodie',
    );
  });
});

import { TestBed } from '@angular/core/testing';
import { StoreData, Transaction } from '../data/model';
import { defaultCategories } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { GameEvents } from '../mascot/game-events';
import { de } from '../i18n/de';
import { TextKey } from '../i18n/en';
import { interpolate } from '../i18n/translate';
import { celebrationFor, describeEvent, Game, NOW } from './game';
import { bossForMonth } from './boss';
import { QUESTS } from './quests';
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

  const food = {
    id: 'rent',
    name: 'Food',
    icon: 'x',
    color: '#fff',
    monthlyLimitCents: 300000,
  };

  it('unlocks First log and refreshes the streak from days within the pace', () => {
    const data = {
      ...emptyData(),
      categories: [food],
      transactions: [tx('2026-11-24'), tx('2026-11-26')],
    };
    const { game, events } = reconcileGame(data, '2026-11-26');
    expect(game.streakDays).toBe(2);
    expect(game.badges).toEqual(['first-log']);
    expect(events).toEqual([{ kind: 'badge', id: 'first-log', name: 'First log' }]);
  });

  it('gives no XP for synced bookings', () => {
    const data = {
      ...emptyData(),
      categories: [food],
      transactions: [tx('2026-11-24', { source: 'import' })],
    };
    expect(reconcileGame(data, '2026-11-26').game.xp).toBe(0);
  });

  it('pays a quest reward once and levels up', () => {
    const days = ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'];
    const data: StoreData = {
      ...emptyData(),
      categories: [food],
      transactions: [tx('2026-11-21'), tx('2026-11-25')],
    };
    expect(days).toHaveLength(5);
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

  describe('monthly result', () => {
    // 3000 € of variable limits; December 2026 is the first month that pays.
    const play = (spentCents: number, today: string, over: Partial<StoreData> = {}): StoreData => ({
      ...emptyData(),
      categories: [food],
      transactions: [tx('2026-12-10', { amountCents: spentCents, source: 'import' })],
      ...over,
    });
    // Quest rewards would blur the month XP, so every quest counts as done, also for the
    // renewing ones in every week and month around the test dates.
    const periodKeys = [
      '2026-12',
      '2027-01',
      ...Array.from({ length: 12 }, (_, i) => `2026-W${String(45 + i).padStart(2, '0')}`),
      ...Array.from({ length: 6 }, (_, i) => `2027-W${String(1 + i).padStart(2, '0')}`),
    ];
    const quiet = (d: StoreData): StoreData => ({
      ...d,
      game: {
        ...d.game,
        completedQuests: QUESTS.flatMap((q) =>
          q.period === 'once' ? [q.id] : periodKeys.map((k) => `${q.id}:${k}`),
        ),
      },
    });

    it('pays XP for a month within the variable budgets once the grace period has passed', () => {
      const data = quiet(play(280000, '2027-01-04'));
      expect(reconcileGame(data, '2027-01-03').game.xp).toBe(0);
      const { game, events } = reconcileGame(data, '2027-01-04');
      expect(game.xp).toBe(100);
      expect(game.settledMonths).toEqual(['2026-12']);
      expect(events).toContainEqual({ kind: 'month-kept', month: '2026-12', xp: 100 });
    });

    it('adds no second bonus for a clearly-under month; the boss pays that one', () => {
      expect(reconcileGame(quiet(play(270000, '2027-01-04')), '2027-01-04').game.xp).toBe(100);
    });

    it('pays nothing for a month over the variable budgets, and counts only variable spend', () => {
      expect(reconcileGame(quiet(play(300001, '2027-01-04')), '2027-01-04').game.xp).toBe(0);
      const rent = { ...food, id: 'fixed', name: 'Rent', variable: false };
      const withRent = quiet(play(100000, '2027-01-04', { categories: [food, rent] }));
      withRent.transactions.push(tx('2026-12-11', { amountCents: 900000, categoryId: 'fixed' }));
      expect(reconcileGame(withRent, '2027-01-04').game.xp).toBe(100);
    });

    it('pays each month only once and never pays months before December 2026', () => {
      const data = quiet(play(100000, '2027-01-04'));
      data.transactions.push(tx('2026-11-10', { amountCents: 1000 }));
      const first = reconcileGame(data, '2027-01-04');
      expect(first.game.xp).toBe(100);
      const second = reconcileGame({ ...data, game: first.game }, '2027-01-10');
      expect(second.game.xp).toBe(100);
      expect(second.events.filter((e) => e.kind === 'month-kept')).toEqual([]);
    });

    it('keeps earned XP, badges, quests and a level that the new rules would not give', () => {
      const data = play(300001, '2027-01-04');
      data.game = {
        ...data.game,
        xp: 100,
        level: 5,
        badges: ['budget-keeper'],
        completedQuests: ['log-5-days'],
        ownedItems: ['partyhat'],
      };
      const { game } = reconcileGame(data, '2027-01-04');
      expect(game).toMatchObject({
        xp: 100,
        level: 5,
        badges: expect.arrayContaining(['budget-keeper']),
        completedQuests: ['log-5-days'],
        ownedItems: expect.arrayContaining(['partyhat']),
      });
    });
  });
});

describe('reconcileGame boss', () => {
  const withBudget = (budgetCents: number): StoreData => {
    const d = emptyData();
    d.categories = [
      { id: 'food', name: 'Food', icon: 'x', color: '#000', monthlyLimitCents: budgetCents },
    ];
    return d;
  };
  const spend = (data: StoreData, date: string, amountCents: number): void => {
    data.transactions = [...data.transactions, tx(date, { categoryId: 'food', amountCents })];
  };
  const oldBoss = (month: string, over: Partial<NonNullable<StoreData['game']['boss']>> = {}) => ({
    month,
    name: 'Waste Oni',
    maxHp: 600,
    hp: 300,
    rewardItem: 'mask',
    ...over,
  });

  /** XP a settled boss added, ignoring quests that the test transactions complete. */
  const bossXp = (data: StoreData, today: string): number => {
    const archived = {
      month: '2026-10',
      name: 'Waste Oni',
      maxHp: 600,
      defeated: false,
      rewardItem: 'mask',
    };
    const without = { ...data, game: { ...data.game, pastBosses: [archived] } };
    return reconcileGame(data, today).game.xp - reconcileGame(without, today).game.xp;
  };

  it('starts no boss without variable limits', () => {
    const data = emptyData();
    expect(reconcileGame(data, '2026-11-10').game).toBe(data.game);
    const fixed = emptyData();
    fixed.categories = [
      { id: 'rent', name: 'Rent', icon: 'x', color: '#000', monthlyLimitCents: 90000 },
    ];
    expect(reconcileGame(fixed, '2026-11-10').game.boss).toBeNull();
  });

  it('starts the boss of the month with HP from the limits and follows the pace', () => {
    const data = withBudget(60000);
    const { game } = reconcileGame(data, '2026-11-01');
    expect(game.boss).toEqual({
      month: '2026-11',
      name: bossForMonth('2026-11'),
      maxHp: 600,
      hp: 600,
      rewardItem: 'bell',
    });
    // 20 € pace per day, nothing spent: 4 finished days -> 600 - 160.
    const later = reconcileGame({ ...data, game }, '2026-11-05').game;
    expect(later.boss?.hp).toBe(440);
    expect(reconcileGame({ ...data, game: later }, '2026-11-05').game).toBe(later);
  });

  it('heals the boss when spending more than the pace', () => {
    const data = withBudget(60000);
    spend(data, '2026-11-02', 10000);
    // pace 80 €, spent 100 €: 600 - 2 * 80 + 100.
    expect(reconcileGame(data, '2026-11-05').game.boss?.hp).toBe(540);
  });

  it('ignores savings transfers', () => {
    const data = withBudget(60000);
    data.savingsTransfers = [{ id: 's', amountCents: 500000, date: '2026-11-03' }];
    const boss = reconcileGame(data, '2026-11-05').game.boss;
    expect(boss?.hp).toBe(440);
    expect(boss?.defeated).toBeFalsy();
  });

  it('never defeats the boss in the middle of the month, even with a huge lead', () => {
    const { game, events } = reconcileGame(withBudget(60000), '2026-11-30');
    expect(game.boss).toMatchObject({ hp: 1 });
    expect(game.boss?.defeated).toBeFalsy();
    expect(events).toEqual([]);
    expect(game.ownedItems).toEqual([]);
  });

  it('loads old running bosses with startedOn and a defeated flag, and recomputes them', () => {
    const data = withBudget(60000);
    data.game.boss = oldBoss('2026-11', {
      hp: 0,
      defeated: true,
      startedOn: '2026-11-20',
      rewardItem: 'bell',
    });
    const boss = reconcileGame(data, '2026-11-05').game.boss;
    expect(boss).toMatchObject({ hp: 440 });
    expect(boss?.defeated).toBeUndefined();
    expect(boss?.startedOn).toBeUndefined();
  });

  it('caps the HP of an overspent boss in evaluation at the maximum', () => {
    const data = withBudget(60000);
    data.game.boss = oldBoss('2026-10');
    spend(data, '2026-10-20', 200000);
    expect(reconcileGame(data, '2026-11-02').game.boss?.hp).toBe(600);
  });

  it('keeps an old boss in evaluation during the grace period and pays nothing', () => {
    const data = withBudget(60000);
    data.game.boss = oldBoss('2026-10');
    spend(data, '2026-10-20', 30000);
    const { game, events } = reconcileGame(data, '2026-11-03');
    expect(game.boss).toMatchObject({ month: '2026-10', hp: 0 });
    expect(game.pastBosses ?? []).toEqual([]);
    expect(game.ownedItems).not.toContain('mask');
    expect(bossXp(data, '2026-11-03')).toBe(0);
    expect(events.filter((e) => e.kind.startsWith('boss'))).toEqual([]);
  });

  it('lets a late booking change the result during the grace period', () => {
    const data = withBudget(60000);
    data.game.boss = oldBoss('2026-10');
    spend(data, '2026-10-20', 50000);
    const first = reconcileGame(data, '2026-11-02').game;
    expect(first.boss?.hp).toBe(0);
    spend(data, '2026-10-31', 20000);
    const second = reconcileGame({ ...data, game: first }, '2026-11-03').game;
    expect(second.boss?.hp).toBe(100);
    expect(second.pastBosses ?? []).toEqual([]);
  });

  it('defeats the boss at settlement when the budget was kept, owns the reward and archives it', () => {
    const data = withBudget(60000);
    data.game.boss = oldBoss('2026-10');
    spend(data, '2026-10-20', 57000);
    const { game, events } = reconcileGame(data, '2026-11-04');
    expect(game.pastBosses).toEqual([
      { month: '2026-10', name: 'Waste Oni', maxHp: 600, defeated: true, rewardItem: 'mask' },
    ]);
    expect(game.ownedItems).toContain('mask');
    expect(events).toContainEqual({ kind: 'boss-defeated', name: 'Waste Oni', rewardItem: 'mask' });
    expect(game.boss?.month).toBe('2026-11');
    const again = reconcileGame({ ...data, game }, '2026-11-04');
    expect(again.game).toBe(game);
    expect(again.events).toEqual([]);
  });

  it('lets the boss escape when the budget was exceeded', () => {
    const data = withBudget(60000);
    data.game.boss = oldBoss('2026-10');
    spend(data, '2026-10-20', 60001);
    const { game, events } = reconcileGame(data, '2026-11-05');
    expect(game.pastBosses).toEqual([
      { month: '2026-10', name: 'Waste Oni', maxHp: 600, defeated: false, rewardItem: 'mask' },
    ]);
    expect(game.ownedItems).not.toContain('mask');
    expect(events.filter((e) => e.kind.startsWith('boss'))).toEqual([
      { kind: 'boss-escaped', name: 'Waste Oni', rewardItem: 'mask' },
    ]);
    const again = reconcileGame({ ...data, game }, '2026-11-06');
    expect(again.events.filter((e) => e.kind.startsWith('boss'))).toEqual([]);
  });

  it('nets categories at settlement', () => {
    const data = withBudget(10000);
    data.categories.push({
      id: 'fun',
      name: 'Fun',
      icon: 'x',
      color: '#000',
      monthlyLimitCents: 30000,
    });
    data.game.boss = oldBoss('2026-10', { maxHp: 400 });
    spend(data, '2026-10-20', 20000);
    data.transactions.push(tx('2026-10-21', { categoryId: 'fun', amountCents: 10000 }));
    expect(reconcileGame(data, '2026-11-04').game.pastBosses?.[0].defeated).toBe(true);
  });

  it('pays the bonus XP once at 90 % or less and announces it', () => {
    const data = withBudget(60000);
    data.game.boss = oldBoss('2026-10');
    spend(data, '2026-10-20', 54000);
    const { game, events } = reconcileGame(data, '2026-11-04');
    expect(bossXp(data, '2026-11-04')).toBe(50);
    expect(game.pastBosses?.[0]).toMatchObject({ defeated: true, bonusPaid: true });
    expect(events).toContainEqual({ kind: 'boss-bonus', xp: 50 });
    expect(reconcileGame({ ...data, game }, '2026-11-10').game.xp).toBe(game.xp);
  });

  it('pays no bonus just above 90 % of the limits', () => {
    const data = withBudget(60000);
    data.game.boss = oldBoss('2026-10');
    spend(data, '2026-10-20', 54001);
    const { game, events } = reconcileGame(data, '2026-11-04');
    expect(bossXp(data, '2026-11-04')).toBe(0);
    expect(game.pastBosses?.[0].bonusPaid).toBeUndefined();
    expect(events.some((e) => e.kind === 'boss-bonus')).toBe(false);
  });

  it('does not pay twice when the month is already archived', () => {
    const data = withBudget(60000);
    data.game.boss = oldBoss('2026-10');
    data.game.pastBosses = [
      { month: '2026-10', name: 'Waste Oni', maxHp: 600, defeated: true, rewardItem: 'mask' },
    ];
    spend(data, '2026-10-20', 1000);
    const { game, events } = reconcileGame(data, '2026-11-04');
    expect(bossXp(data, '2026-11-04')).toBe(0);
    expect(game.pastBosses).toHaveLength(1);
    expect(events.filter((e) => e.kind.startsWith('boss'))).toEqual([]);
  });

  it('does not own the reward twice when the item is already owned', () => {
    const data = withBudget(60000);
    data.game.boss = oldBoss('2026-10');
    data.game.ownedItems = ['mask'];
    expect(
      reconcileGame(data, '2026-11-04').game.ownedItems.filter((i) => i === 'mask'),
    ).toHaveLength(1);
  });

  it('loads a game state without pastBosses', () => {
    const data = withBudget(60000);
    data.game.boss = oldBoss('2026-10');
    delete data.game.pastBosses;
    expect(reconcileGame(data, '2026-11-04').game.pastBosses).toHaveLength(1);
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
    expect(store.game()).toMatchObject({ xp: 10, streakDays: 0, badges: ['first-log'] });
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
    expect(first.game.newItems).toEqual(['xmas-hoodie']);

    const second = reconcileGame({ ...data, game: first.game }, '2027-01-05');
    expect(second.game.ownedItems).toContain('xmas-hoodie');
    expect(second.events.filter((e) => e.kind === 'item-unlocked')).toEqual([]);
  });
});

describe('celebrationFor', () => {
  it('celebrates level-up, quest, boss and item with a badge and a name', () => {
    expect(celebrationFor({ kind: 'level-up', level: 4 })).toEqual({
      kind: 'level-up',
      badge: '4',
    });
    expect(
      celebrationFor({ kind: 'quest', id: 'log-5-days', name: 'Five in a row', rewardXp: 50 }),
    ).toMatchObject({ kind: 'quest', badge: '+50 XP', detail: 'Five in a row' });
    expect(
      celebrationFor({ kind: 'boss-defeated', name: 'Waste Oni', rewardItem: 'crown' }),
    ).toMatchObject({ kind: 'boss-defeated' });
    expect(
      celebrationFor({ kind: 'boss-defeated', name: 'Waste Oni', rewardItem: 'crown' }),
    ).toMatchObject({ rewardItem: 'crown' });
    const escaped = celebrationFor({
      kind: 'boss-escaped',
      name: 'Waste Oni',
      rewardItem: 'crown',
    });
    expect(escaped).toMatchObject({ kind: 'boss-escaped' });
    expect(escaped?.rewardItem).toBeUndefined();
    expect(celebrationFor({ kind: 'item-unlocked', id: 'xmas-hoodie' })).toMatchObject({
      kind: 'item',
    });
  });

  it('leaves small events as a bubble line', () => {
    expect(celebrationFor({ kind: 'badge', id: 'first-log', name: 'First log' })).toBeNull();
    expect(celebrationFor({ kind: 'month-kept', month: '2026-12', xp: 100 })).toBeNull();
    expect(celebrationFor({ kind: 'boss-bonus', xp: 50 })).toBeNull();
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

  it('describes a kept month', () => {
    const kept = { kind: 'month-kept', month: '2026-12', xp: 100 } as const;
    expect(describeEvent(kept)).toBe('Month kept within the budgets! (+100 XP)');
    expect(describeEvent(kept, t)).toBe('Monat im Budget geblieben! (+100 XP)');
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
    expect(
      describeEvent({ kind: 'boss-escaped', name: 'Waste Oni', rewardItem: 'crown' }, t),
    ).toContain('entkommen');
    expect(describeEvent({ kind: 'boss-defeated', name: 'kappa', rewardItem: 'bell' }, t)).toBe(
      'Kappa der Lieferdienste besiegt! Freigeschaltet: Goldglöckchen',
    );
    expect(
      describeEvent({ kind: 'boss-defeated', name: 'My own boss', rewardItem: 'bell' }, t),
    ).toContain('My own boss besiegt!');
    expect(describeEvent({ kind: 'boss-bonus', xp: 50 }, t)).toContain('+50 XP');
    expect(describeEvent({ kind: 'item-unlocked', id: 'xmas-hoodie' }, t)).toBe(
      'Neues Kleidungsstück freigeschaltet: Weihnachts-Dackel-Hoodie',
    );
  });
});

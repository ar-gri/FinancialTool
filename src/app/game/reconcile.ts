import { BossProgress, GameState, IsoDate, PastBoss, StoreData } from '../data/model';
import { totalBudget } from '../data/selectors';
import { badgeStatuses } from './badges';
import { WARDROBE_ITEMS } from './items';
import { BOSS_NAME, bossMaxHp, damageEvents, remainingHp, rewardForMonth } from './boss';
import { questStatuses } from './quests';
import { currentStreak, loggedDays } from './streak';
import { levelForXp } from './xp';

export type GameEvent =
  | { kind: 'level-up'; level: number }
  | { kind: 'quest'; id: string; name: string; rewardXp: number }
  | { kind: 'badge'; id: string; name: string }
  | { kind: 'boss-defeated'; name: string; rewardItem: string }
  | { kind: 'item-unlocked'; id: string };

/**
 * Brings the persisted game state in line with the data: pays out newly completed quests,
 * unlocks badges, refreshes level and streak and advances the monthly boss. Returns the same
 * `game` object when nothing changed, so the caller can skip the write.
 */
export function reconcileGame(
  data: StoreData,
  today: IsoDate,
): { game: GameState; events: GameEvent[] } {
  const progress = reconcileProgress(data, today);
  const afterProgress = progress.game === data.game ? data : { ...data, game: progress.game };
  const boss = reconcileBoss(afterProgress, today);
  const items = reconcileItems(
    boss.game === afterProgress.game ? afterProgress : { ...afterProgress, game: boss.game },
    today,
  );
  return { game: items.game, events: [...progress.events, ...boss.events, ...items.events] };
}

/** Owns every catalog item whose unlock rule holds; an owned item stays owned. */
function reconcileItems(data: StoreData, today: IsoDate): { game: GameState; events: GameEvent[] } {
  const owned = data.game.ownedItems;
  const added = WARDROBE_ITEMS.filter((i) => !owned.includes(i.id) && i.unlocked?.(data, today));
  if (added.length === 0) return { game: data.game, events: [] };
  return {
    game: { ...data.game, ownedItems: [...owned, ...added.map((i) => i.id)] },
    events: added.map((i) => ({ kind: 'item-unlocked', id: i.id })),
  };
}

/**
 * Settles the boss of its own month: HP follows the damage dealt, and the first time it reaches
 * 0 the boss counts as defeated and its reward item is owned. `maxHp` follows the budget until
 * the boss is defeated.
 */
function settleBoss(
  data: StoreData,
  boss: BossProgress,
  today: IsoDate,
): { boss: BossProgress; events: GameEvent[] } {
  const budget = totalBudget(data.categories, boss.month);
  const maxHp = boss.defeated || budget <= 0 ? boss.maxHp : bossMaxHp(budget);
  const hp = boss.defeated
    ? 0
    : remainingHp(maxHp, damageEvents(data, boss.month, today, boss.startedOn));
  const defeated = boss.defeated || hp === 0;
  const events: GameEvent[] = [];
  if (defeated && !boss.defeated) {
    events.push({ kind: 'boss-defeated', name: boss.name, rewardItem: boss.rewardItem });
  }
  const unchanged = maxHp === boss.maxHp && hp === boss.hp && defeated === !!boss.defeated;
  return { boss: unchanged ? boss : { ...boss, maxHp, hp, defeated }, events };
}

/**
 * Archives a boss of an earlier month into the history, starts the boss of the current month
 * once there is a budget, and settles the current one.
 */
function reconcileBoss(data: StoreData, today: IsoDate): { game: GameState; events: GameEvent[] } {
  const old = data.game;
  const month = today.slice(0, 7);
  const events: GameEvent[] = [];
  let boss = old.boss;
  const oldPast = old.pastBosses ?? [];
  let pastBosses = oldPast;
  let ownedItems = old.ownedItems;
  const award = (e: GameEvent[]) => {
    for (const event of e) {
      if (event.kind === 'boss-defeated' && !ownedItems.includes(event.rewardItem)) {
        ownedItems = [...ownedItems, event.rewardItem];
      }
    }
    events.push(...e);
  };

  if (boss && boss.month < month) {
    // The old month is over, so settling it with today's date sees every day of that month.
    const settled = settleBoss(data, boss, today);
    award(settled.events);
    const past: PastBoss = {
      month: settled.boss.month,
      name: settled.boss.name,
      maxHp: settled.boss.maxHp,
      defeated: !!settled.boss.defeated,
      rewardItem: settled.boss.rewardItem,
    };
    if (!pastBosses.some((p) => p.month === past.month)) pastBosses = [...pastBosses, past];
    boss = null;
  }
  const newMaxHp = bossMaxHp(totalBudget(data.categories, month));
  if (!boss && newMaxHp > 0) {
    boss = {
      month,
      name: BOSS_NAME,
      maxHp: newMaxHp,
      hp: newMaxHp,
      rewardItem: rewardForMonth(month),
      startedOn: today,
    };
  }
  if (boss && boss.month === month) {
    const settled = settleBoss(data, boss, today);
    award(settled.events);
    boss = settled.boss;
  }

  if (boss === old.boss && pastBosses === oldPast && ownedItems === old.ownedItems) {
    return { game: old, events };
  }
  return { game: { ...old, boss, pastBosses, ownedItems }, events };
}

function reconcileProgress(
  data: StoreData,
  today: IsoDate,
): { game: GameState; events: GameEvent[] } {
  const old = data.game;
  const events: GameEvent[] = [];

  const newQuests = questStatuses(data, today).filter(
    (q) => q.done && !old.completedQuests.includes(q.id),
  );
  const xp = old.xp + newQuests.reduce((sum, q) => sum + q.rewardXp, 0);
  const completedQuests = [...old.completedQuests, ...newQuests.map((q) => q.id)];
  for (const q of newQuests)
    events.push({ kind: 'quest', id: q.id, name: q.name, rewardXp: q.rewardXp });

  const level = levelForXp(xp);
  if (level > old.level) events.push({ kind: 'level-up', level });

  const afterQuests: StoreData = { ...data, game: { ...old, xp, level, completedQuests } };
  const newBadges = badgeStatuses(afterQuests, today).filter(
    (b) => b.isUnlocked && !old.badges.includes(b.id),
  );
  for (const b of newBadges) events.push({ kind: 'badge', id: b.id, name: b.name });

  const streakDays = currentStreak(loggedDays(data.transactions), today);
  const unchanged =
    xp === old.xp &&
    level === old.level &&
    streakDays === old.streakDays &&
    newBadges.length === 0 &&
    newQuests.length === 0;
  if (unchanged) return { game: old, events };

  const badges = [...old.badges, ...newBadges.map((b) => b.id)];
  return { game: { ...old, xp, level, streakDays, completedQuests, badges }, events };
}

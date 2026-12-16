import { BossProgress, GameState, IsoDate, PastBoss, StoreData } from '../data/model';
import { totalBudget } from '../data/selectors';
import { addMonths } from '../data/month';
import { badgeStatuses } from './badges';
import { WARDROBE_ITEMS } from './items';
import { BOSS_NAME, bossMaxHp, damageEvents, remainingHp, rewardForMonth } from './boss';
import { questStatuses } from './quests';
import { currentStreak, keptDays } from './streak';
import { variableMonth } from './variable-budget';
import { levelForXp, XP_MONTH_KEPT, XP_MONTH_UNDER } from './xp';

/** The first month whose result pays XP; earlier months were played under the old rules. */
export const RESULT_XP_FROM = '2026-12';

/** Day of the next month from which a finished month is final, as late bank bookings can still arrive before. */
export const SETTLE_DAY = 4;

export type GameEvent =
  | { kind: 'level-up'; level: number }
  | { kind: 'quest'; id: string; name: string; rewardXp: number }
  | { kind: 'badge'; id: string; name: string }
  | { kind: 'month-kept'; month: string; xp: number; bonusXp: number }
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

/**
 * The finished months that are now final (from the `SETTLE_DAY` of the next month on), have not
 * been settled yet, and start at `RESULT_XP_FROM`. Months before it are never paid, so existing
 * users get no windfall for history.
 */
function monthsToSettle(game: GameState, today: IsoDate): string[] {
  const months: string[] = [];
  const settled = game.settledMonths ?? [];
  for (let month = RESULT_XP_FROM; ; month = addMonths(month, 1)) {
    if (today < `${addMonths(month, 1)}-${String(SETTLE_DAY).padStart(2, '0')}`) break;
    if (!settled.includes(month)) months.push(month);
  }
  return months;
}

/**
 * Pays the monthly result: XP for a month within the variable budgets, plus a bonus for finishing
 * clearly under them. Every settled month is remembered, so it is evaluated and paid only once.
 */
function settleMonths(
  data: StoreData,
  today: IsoDate,
): { xp: number; settledMonths: string[] | undefined; events: GameEvent[] } {
  const events: GameEvent[] = [];
  const due = monthsToSettle(data.game, today);
  let xp = 0;
  for (const month of due) {
    const result = variableMonth(data, month);
    if (!result || !result.kept || !data.transactions.some((t) => t.date.startsWith(month)))
      continue;
    const bonusXp = result.clearlyUnder ? XP_MONTH_UNDER : 0;
    xp += XP_MONTH_KEPT + bonusXp;
    events.push({ kind: 'month-kept', month, xp: XP_MONTH_KEPT + bonusXp, bonusXp });
  }
  return {
    xp,
    settledMonths: due.length > 0 ? [...(data.game.settledMonths ?? []), ...due] : undefined,
    events,
  };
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
  const months = settleMonths(data, today);
  const xp = old.xp + newQuests.reduce((sum, q) => sum + q.rewardXp, 0) + months.xp;
  const completedQuests = [...old.completedQuests, ...newQuests.map((q) => q.id)];
  for (const q of newQuests)
    events.push({ kind: 'quest', id: q.id, name: q.name, rewardXp: q.rewardXp });

  events.push(...months.events);

  // XP only ever grows, but a level never goes down even if the curve or the XP rules change.
  const level = Math.max(old.level, levelForXp(xp));
  if (level > old.level) events.push({ kind: 'level-up', level });

  const afterQuests: StoreData = { ...data, game: { ...old, xp, level, completedQuests } };
  const newBadges = badgeStatuses(afterQuests, today).filter(
    (b) => b.isUnlocked && !old.badges.includes(b.id),
  );
  for (const b of newBadges) events.push({ kind: 'badge', id: b.id, name: b.name });

  const streakDays = currentStreak(keptDays(data, today), today);
  const unchanged =
    xp === old.xp &&
    level === old.level &&
    streakDays === old.streakDays &&
    newBadges.length === 0 &&
    newQuests.length === 0 &&
    !months.settledMonths;
  if (unchanged) return { game: old, events };

  const badges = [...old.badges, ...newBadges.map((b) => b.id)];
  const settledMonths = months.settledMonths ?? old.settledMonths;
  return {
    game: {
      ...old,
      xp,
      level,
      streakDays,
      completedQuests,
      badges,
      ...(settledMonths ? { settledMonths } : {}),
    },
    events,
  };
}

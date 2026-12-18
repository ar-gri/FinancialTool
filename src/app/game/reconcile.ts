import { BossProgress, GameState, IsoDate, PastBoss, StoreData } from '../data/model';
import { addMonths } from '../data/month';
import { badgeStatuses } from './badges';
import { WARDROBE_ITEMS } from './items';
import {
  BOSS_BONUS_XP,
  bossForMonth,
  bossHp,
  bossMaxHp,
  bossStanding,
  budgetKept,
  earnsBonus,
  rewardForMonth,
  settleDate,
} from './boss';
import { questStatuses } from './quests';
import { currentStreak, keptDays } from './streak';
import { levelForXp, XP_MONTH_KEPT } from './xp';

/** The first month whose result pays XP; earlier months were played under the old rules. */
export const RESULT_XP_FROM = '2026-12';

export type GameEvent =
  | { kind: 'level-up'; level: number }
  | { kind: 'quest'; id: string; name: string; rewardXp: number }
  | { kind: 'badge'; id: string; name: string }
  | { kind: 'month-kept'; month: string; xp: number }
  | { kind: 'boss-defeated'; name: string; rewardItem: string }
  | { kind: 'boss-escaped'; name: string; rewardItem: string }
  | { kind: 'boss-bonus'; xp: number }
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
    game: {
      ...data.game,
      ownedItems: [...owned, ...added.map((i) => i.id)],
      newItems: [...(data.game.newItems ?? []), ...added.map((i) => i.id)],
    },
    events: added.map((i) => ({ kind: 'item-unlocked', id: i.id })),
  };
}

/**
 * Brings the boss of its own month in line with the variable budgets: `maxHp` follows the
 * limits and HP the pace. A running boss is never defeated; that happens in `reconcileBoss`
 * once the month is settled. Without limits the boss stays as it is.
 */
function settleBoss(data: StoreData, boss: BossProgress, today: IsoDate): BossProgress {
  const standing = bossStanding(data, boss.month);
  if (standing.limitCents <= 0) return boss;
  const maxHp = bossMaxHp(standing.limitCents);
  const hp = bossHp(standing, boss.month, today);
  const stale = boss.defeated !== undefined || boss.startedOn !== undefined;
  if (maxHp === boss.maxHp && hp === boss.hp && !stale) return boss;
  const { defeated: _defeated, startedOn: _startedOn, ...rest } = boss;
  return { ...rest, maxHp, hp };
}

/**
 * Settles the boss of a finished month once the grace period is over: it is defeated when the
 * variable budget was kept, pays its reward item and, at 90 % or less, a bonus once, and goes
 * into the history.
 */
function archiveBoss(
  data: StoreData,
  boss: BossProgress,
  today: IsoDate,
): { past: PastBoss; events: GameEvent[]; bonusXp: number } {
  const final = settleBoss(data, boss, today);
  const standing = bossStanding(data, boss.month);
  const defeated = budgetKept(standing);
  const bonus = defeated && earnsBonus(standing);
  const events: GameEvent[] = [];
  if (defeated) {
    events.push({ kind: 'boss-defeated', name: boss.name, rewardItem: boss.rewardItem });
  } else {
    events.push({ kind: 'boss-escaped', name: boss.name, rewardItem: boss.rewardItem });
  }
  if (bonus) events.push({ kind: 'boss-bonus', xp: BOSS_BONUS_XP });
  return {
    past: {
      month: final.month,
      name: final.name,
      maxHp: final.maxHp,
      defeated,
      rewardItem: final.rewardItem,
      ...(bonus ? { bonusPaid: true } : {}),
    },
    events,
    bonusXp: bonus ? BOSS_BONUS_XP : 0,
  };
}

/**
 * Settles the boss of an earlier month once its grace period is over and archives it, starts the
 * boss of the current month once there are variable limits, and updates the current one. During
 * the grace period the old boss stays in place, still changing with late bookings and paying
 * nothing.
 */
function reconcileBoss(data: StoreData, today: IsoDate): { game: GameState; events: GameEvent[] } {
  const old = data.game;
  const month = today.slice(0, 7);
  const events: GameEvent[] = [];
  let boss = old.boss;
  const oldPast = old.pastBosses ?? [];
  let pastBosses = oldPast;
  let ownedItems = old.ownedItems;
  let newItems = old.newItems;
  let xp = old.xp;

  if (boss && boss.month < month) {
    if (today < settleDate(boss.month)) {
      boss = settleBoss(data, boss, today);
      return finish();
    }
    if (!pastBosses.some((p) => p.month === boss!.month)) {
      const archived = archiveBoss(data, boss, today);
      pastBosses = [...pastBosses, archived.past];
      xp += archived.bonusXp;
      for (const event of archived.events) {
        if (event.kind === 'boss-defeated' && !ownedItems.includes(event.rewardItem)) {
          ownedItems = [...ownedItems, event.rewardItem];
          newItems = [...(newItems ?? []), event.rewardItem];
        }
      }
      events.push(...archived.events);
    }
    boss = null;
  }
  const standing = bossStanding(data, month);
  const newMaxHp = bossMaxHp(standing.limitCents);
  if (!boss && newMaxHp > 0) {
    boss = {
      month,
      name: bossForMonth(month),
      maxHp: newMaxHp,
      hp: newMaxHp,
      rewardItem: rewardForMonth(month),
    };
  }
  if (boss && boss.month === month) boss = settleBoss(data, boss, today);
  return finish();

  function finish(): { game: GameState; events: GameEvent[] } {
    if (
      boss === old.boss &&
      pastBosses === oldPast &&
      ownedItems === old.ownedItems &&
      xp === old.xp
    ) {
      return { game: old, events };
    }
    const level = levelForXp(xp);
    return {
      game: {
        ...old,
        boss,
        pastBosses,
        ownedItems,
        ...(newItems ? { newItems } : {}),
        xp,
        level: Math.max(level, old.level),
      },
      events,
    };
  }
}

/**
 * The finished months that are now final (from `settleDate` on, as for the boss), have not
 * been settled yet, and start at `RESULT_XP_FROM`. Months before it are never paid, so existing
 * users get no windfall for history.
 */
function monthsToSettle(game: GameState, today: IsoDate): string[] {
  const months: string[] = [];
  const settled = game.settledMonths ?? [];
  for (let month = RESULT_XP_FROM; ; month = addMonths(month, 1)) {
    if (today < settleDate(month)) break;
    if (!settled.includes(month)) months.push(month);
  }
  return months;
}

/**
 * Pays the monthly result: XP for a month within the variable budgets (the same test as the
 * boss win). The bonus for finishing clearly under them is the boss's `boss-bonus`. Every settled month is remembered, so it is evaluated and paid only once.
 */
function settleMonths(
  data: StoreData,
  today: IsoDate,
): { xp: number; settledMonths: string[] | undefined; events: GameEvent[] } {
  const events: GameEvent[] = [];
  const due = monthsToSettle(data.game, today);
  let xp = 0;
  for (const month of due) {
    if (
      !budgetKept(bossStanding(data, month)) ||
      !data.transactions.some((t) => t.date.startsWith(month))
    )
      continue;
    xp += XP_MONTH_KEPT;
    events.push({ kind: 'month-kept', month, xp: XP_MONTH_KEPT });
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

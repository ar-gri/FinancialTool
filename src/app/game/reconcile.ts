import { BossProgress, GameState, IsoDate, PastBoss, StoreData } from '../data/model';
import { addMonths } from '../data/month';
import { badgeStatuses } from './badges';
import {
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
import { currentStreak, currentStreakStart, keptDays } from './streak';
import {
  GOLD_BOSS_BONUS,
  GOLD_GOAL_COMPLETED,
  GOLD_MONTH_KEPT,
  GOLD_STREAK_MILESTONES,
} from './gold';
import { isCompleted, savedCents } from './goals';

/** The first month whose result pays gold; earlier months were played under the old rules. */
export const RESULT_GOLD_FROM = '2026-12';

export type GameEvent =
  | { kind: 'quest'; id: string; name: string; rewardGold: number }
  | { kind: 'badge'; id: string; name: string }
  | { kind: 'month-kept'; month: string; gold: number }
  | { kind: 'boss-defeated'; name: string; rewardItem: string }
  | { kind: 'boss-escaped'; name: string; rewardItem: string }
  | { kind: 'boss-bonus'; gold: number }
  | { kind: 'goal-completed'; goalId: string; name: string; gold: number }
  | { kind: 'streak-milestone'; days: number; gold: number };

/**
 * Brings the persisted game state in line with the data: pays out newly completed quests,
 * goals and streak milestones in gold, unlocks badges, refreshes the streak and advances the monthly boss. Returns the same
 * `game` object when nothing changed, so the caller can skip the write.
 */
export function reconcileGame(
  data: StoreData,
  today: IsoDate,
): { game: GameState; events: GameEvent[] } {
  const progress = reconcileProgress(data, today);
  const afterProgress = progress.game === data.game ? data : { ...data, game: progress.game };
  const boss = reconcileBoss(afterProgress, today);
  return { game: boss.game, events: [...progress.events, ...boss.events] };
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
): { past: PastBoss; events: GameEvent[]; bonusGold: number } {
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
  if (bonus) events.push({ kind: 'boss-bonus', gold: GOLD_BOSS_BONUS });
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
    bonusGold: bonus ? GOLD_BOSS_BONUS : 0,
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
  let goldEarned = old.goldEarned;

  if (boss && boss.month < month) {
    if (today < settleDate(boss.month)) {
      boss = settleBoss(data, boss, today);
      return finish();
    }
    if (!pastBosses.some((p) => p.month === boss!.month)) {
      const archived = archiveBoss(data, boss, today);
      pastBosses = [...pastBosses, archived.past];
      goldEarned += archived.bonusGold;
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
      goldEarned === old.goldEarned
    ) {
      return { game: old, events };
    }
    return {
      game: {
        ...old,
        boss,
        pastBosses,
        ownedItems,
        ...(newItems ? { newItems } : {}),
        goldEarned,
      },
      events,
    };
  }
}

/**
 * The finished months that are now final (from `settleDate` on, as for the boss), have not
 * been settled yet, and start at `RESULT_GOLD_FROM`. Months before it are never paid, so existing
 * users get no windfall for history.
 */
function monthsToSettle(game: GameState, today: IsoDate): string[] {
  const months: string[] = [];
  const settled = game.settledMonths ?? [];
  for (let month = RESULT_GOLD_FROM; ; month = addMonths(month, 1)) {
    if (today < settleDate(month)) break;
    if (!settled.includes(month)) months.push(month);
  }
  return months;
}

/**
 * Pays the monthly result: gold for a month within the variable budgets (the same test as the
 * boss win). The bonus for finishing clearly under them is the boss's `boss-bonus`. Every settled month is remembered, so it is evaluated and paid only once.
 */
function settleMonths(
  data: StoreData,
  today: IsoDate,
): { gold: number; settledMonths: string[] | undefined; events: GameEvent[] } {
  const events: GameEvent[] = [];
  const due = monthsToSettle(data.game, today);
  let gold = 0;
  for (const month of due) {
    if (
      !budgetKept(bossStanding(data, month)) ||
      !data.transactions.some((t) => t.date.startsWith(month))
    )
      continue;
    gold += GOLD_MONTH_KEPT;
    events.push({ kind: 'month-kept', month, gold: GOLD_MONTH_KEPT });
  }
  return {
    gold,
    settledMonths: due.length > 0 ? [...(data.game.settledMonths ?? []), ...due] : undefined,
    events,
  };
}

/** Pays each finished savings goal once; `goldPaid` remembers which. */
function payGoals(data: StoreData): { gold: number; keys: string[]; events: GameEvent[] } {
  const transfers = data.savingsTransfers ?? [];
  const paid = data.game.goldPaid;
  const keys: string[] = [];
  const events: GameEvent[] = [];
  for (const goal of data.goals ?? []) {
    const key = `goal:${goal.id}`;
    if (paid.includes(key) || !isCompleted(goal, savedCents(goal, transfers))) continue;
    keys.push(key);
    events.push({
      kind: 'goal-completed',
      goalId: goal.id,
      name: goal.name,
      gold: GOLD_GOAL_COMPLETED,
    });
  }
  return { gold: keys.length * GOLD_GOAL_COMPLETED, keys, events };
}

/**
 * Pays the milestones the running streak has reached. The key holds the day the streak started,
 * so a milestone pays once per streak and a new streak can pay again.
 */
function payStreak(
  data: StoreData,
  today: IsoDate,
): { gold: number; keys: string[]; events: GameEvent[] } {
  const days = keptDays(data, today);
  const start = currentStreakStart(days, today);
  const length = currentStreak(days, today);
  const keys: string[] = [];
  const events: GameEvent[] = [];
  let gold = 0;
  for (const [milestone, reward] of GOLD_STREAK_MILESTONES) {
    const key = `streak:${start}:${milestone}`;
    if (start === null || length < milestone || data.game.goldPaid.includes(key)) continue;
    keys.push(key);
    gold += reward;
    events.push({ kind: 'streak-milestone', days: milestone, gold: reward });
  }
  return { gold, keys, events };
}

function reconcileProgress(
  data: StoreData,
  today: IsoDate,
): { game: GameState; events: GameEvent[] } {
  const old = data.game;
  const events: GameEvent[] = [];

  const newQuests = questStatuses(data, today).filter((q) => q.earnedKey !== null);
  const months = settleMonths(data, today);
  const goals = payGoals(data);
  const streak = payStreak(data, today);
  const questGold = newQuests.reduce((sum, q) => sum + q.rewardGold, 0);
  const goldEarned = old.goldEarned + questGold + months.gold + goals.gold + streak.gold;
  const goldPaid = [...old.goldPaid, ...goals.keys, ...streak.keys];
  const completedQuests = [...old.completedQuests, ...newQuests.map((q) => q.earnedKey!)];
  for (const q of newQuests)
    events.push({ kind: 'quest', id: q.id, name: q.name, rewardGold: q.rewardGold });

  events.push(...months.events, ...goals.events, ...streak.events);

  const afterQuests: StoreData = { ...data, game: { ...old, completedQuests } };
  const newBadges = badgeStatuses(afterQuests, today).filter(
    (b) => b.isUnlocked && !old.badges.includes(b.id),
  );
  for (const b of newBadges) events.push({ kind: 'badge', id: b.id, name: b.name });

  const streakDays = currentStreak(keptDays(data, today), today);
  const unchanged =
    goldEarned === old.goldEarned &&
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
      goldEarned,
      goldPaid,
      streakDays,
      completedQuests,
      badges,
      ...(settledMonths ? { settledMonths } : {}),
    },
    events,
  };
}

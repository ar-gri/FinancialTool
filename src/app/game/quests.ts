import { partsOf, touchesCategory } from '../data/split';
import { IsoDate, StoreData, Transaction } from '../data/model';
import { forecastMonthEnd } from '../data/forecast';
import { addMonths } from '../data/month';
import { POCKET_CARRY_START, limitInMonth, pocketCarryIn, pocketSpentBy } from '../data/selectors';
import { addDays, daysInMonthOf, weekdayIndex } from './days';
import { keptDays, longestStreak } from './streak';
import { bossStanding, countedCategories } from './boss';
import {
  PeriodSpan,
  QuestPeriodKind,
  BOOKING_DELAY_DAYS,
  RENEWING_FROM,
  completionKey,
  currentPeriod,
  daysLeftInPeriod,
  judgedPeriod,
} from './periods';

export interface QuestProgress {
  current: number;
  target: number;
}

/** How a quest renews: `once` quests are long-term and paid once, ever. */
export type QuestPeriod = QuestPeriodKind;

export interface QuestDefinition {
  id: string;
  name: string;
  description: string;
  rewardGold: number;
  /** `once` quests are paid once, ever; the others are paid once per week or month. */
  period: QuestPeriodKind;
  /** Progress inside `period`; `once` quests get {@link ONCE_PERIOD} and ignore it. */
  progress(data: StoreData, today: IsoDate, period: PeriodSpan): QuestProgress;
}

export interface QuestStatus extends QuestDefinition, QuestProgress {
  /** A `once` quest was completed; always false for renewing quests, see `lastDone`. */
  done: boolean;
  /** Renewing quests: the latest judged period was completed (paid now or earlier). */
  lastDone: boolean;
  /** Renewing quests: key of the current period, which `current` and `target` describe. */
  periodKey: string | null;
  /** Renewing quests: days left in the current period; 0 on its last day. */
  daysLeft: number | null;
  /** The entry for `completedQuests` that is earned now and not yet recorded. */
  earnedKey: string | null;
}

export const ONCE_PERIOD: PeriodSpan = { key: 'once', start: '0000-01-01', end: '9999-12-31' };

const sumInMonth = (transactions: readonly Transaction[], categoryId: string, month: string) =>
  transactions
    .filter((t) => t.date.startsWith(month))
    .flatMap((t) => partsOf(t))
    .filter((p) => p.categoryId === categoryId)
    .reduce((sum, p) => sum + p.amountCents, 0);

function diningProgress(data: StoreData, today: IsoDate): QuestProgress {
  const dining = data.categories.find((c) => c.name.trim().toLowerCase() === 'dining');
  const month = today.slice(0, 7);
  const limit = dining ? limitInMonth(dining, month) : null;
  if (!dining || !limit) return { current: 0, target: 1 };

  const target = daysInMonthOf(today);
  const previous = addMonths(month, -1);
  const previousLimit = limitInMonth(dining, previous);
  const keptLastMonth =
    !!previousLimit &&
    sumInMonth(data.transactions, dining.id, previous) <= previousLimit &&
    data.transactions.some((t) => touchesCategory(t, dining.id) && t.date.startsWith(previous));
  if (keptLastMonth) return { current: target, target };

  const under = sumInMonth(data.transactions, dining.id, month) <= limit;
  return { current: under ? Number(today.slice(8)) : 0, target };
}

/**
 * Nothing spent in the variable budgets on the latest Saturday and Sunday. A day counts once the
 * late bank bookings could have arrived. Fixed costs and recurring bookings do not count as
 * spending, since the user does not decide them on the day.
 */
function noSpendWeekendProgress(data: StoreData, today: IsoDate): QuestProgress {
  const saturday = addDays(today, -((weekdayIndex(today) + 2) % 7));
  const weekend = [saturday, addDays(saturday, 1)];
  const spent = data.transactions.some(
    (t) =>
      weekend.includes(t.date) &&
      t.source !== 'recurring' &&
      partsOf(t).some((p) =>
        countedCategories(data.categories, t.date.slice(0, 7)).has(p.categoryId),
      ),
  );
  const started = data.transactions.some((t) => t.date < saturday);
  if (spent || !started) return { current: 0, target: 2 };
  return {
    current: weekend.filter((d) => d <= addDays(today, -BOOKING_DELAY_DAYS)).length,
    target: 2,
  };
}

/** Non-recurring bookings give the span in which the app is in use; null before the first one. */
function bookedSpan(data: StoreData): { first: IsoDate; last: IsoDate } | null {
  let first: IsoDate | null = null;
  let last: IsoDate | null = null;
  for (const t of data.transactions) {
    if (t.source === 'recurring') continue;
    if (first === null || t.date < first) first = t.date;
    if (last === null || t.date > last) last = t.date;
  }
  return first && last ? { first, last } : null;
}

const NOT_AVAILABLE: QuestProgress = { current: 0, target: 1 };

/**
 * Finished days of the week without variable spending. Like `keptDays`, days before the first and
 * after the last booking and days in a month without a variable limit do not count, so an idle
 * app earns nothing. Recurring bookings and fixed costs are not variable spending.
 */
function calmDaysProgress(data: StoreData, today: IsoDate, period: PeriodSpan): QuestProgress {
  const span = bookedSpan(data);
  if (!span) return { current: 0, target: 2 };
  const counted = new Map<string, ReadonlyMap<string, number>>();
  const countedOf = (month: string) => {
    let c = counted.get(month);
    if (!c) counted.set(month, (c = countedCategories(data.categories, month)));
    return c;
  };
  const spentOn = new Set<IsoDate>();
  for (const t of data.transactions) {
    if (t.source === 'recurring' || t.date < period.start || t.date > period.end) continue;
    if (partsOf(t).some((p) => countedOf(t.date.slice(0, 7)).has(p.categoryId))) {
      spentOn.add(t.date);
    }
  }
  let calm = 0;
  for (let day = period.start; day <= period.end && day < today; day = addDays(day, 1)) {
    if (day < span.first || day > span.last) continue;
    if (countedOf(day.slice(0, 7)).size === 0 || spentOn.has(day)) continue;
    calm++;
  }
  return { current: Math.min(2, calm), target: 2 };
}

/**
 * The month-end forecast of the variable budgets is not negative, read on the last finished day
 * of the week (its Sunday once the week is over). Only variable, non-recurring spending against
 * the variable limits is forecast, so the result does not depend on the current recurring items.
 */
function earlyWarningProgress(data: StoreData, today: IsoDate, period: PeriodSpan): QuestProgress {
  const yesterday = addDays(today, -1);
  const readDay = yesterday < period.end ? yesterday : period.end;
  if (readDay < period.start) return NOT_AVAILABLE;
  const month = readDay.slice(0, 7);
  const counted = countedCategories(data.categories, month);
  let limitCents = 0;
  for (const limit of counted.values()) limitCents += limit;
  const span = bookedSpan(data);
  if (limitCents <= 0 || !span || span.first > readDay || span.last < period.start) {
    return NOT_AVAILABLE;
  }
  const variable: Transaction[] = [];
  for (const t of data.transactions) {
    if (t.source === 'recurring' || t.date > readDay || !t.date.startsWith(month)) continue;
    const parts = partsOf(t).filter((p) => counted.has(p.categoryId));
    if (parts.length === 0) continue;
    const { splits: _splits, ...rest } = t;
    variable.push({
      ...rest,
      amountCents: parts.reduce((sum, p) => sum + p.amountCents, 0),
      categoryId: parts[0].categoryId,
    });
  }
  const forecast = forecastMonthEnd(variable, data.categories, [], limitCents, readDay);
  return { current: forecast.forecastCents >= 0 ? 1 : 0, target: 1 };
}

/** A month that can be judged: variable limits and at least one booking. */
function monthPlayed(data: StoreData, month: string): boolean {
  return (
    bossStanding(data, month).limitCents > 0 &&
    data.transactions.some((t) => t.source !== 'recurring' && t.date.startsWith(month))
  );
}

/** Every counted variable category stays within its limit (the boss rule). */
function perfectMonthProgress(data: StoreData, _today: IsoDate, period: PeriodSpan): QuestProgress {
  const counted = countedCategories(data.categories, period.key);
  if (counted.size === 0 || !monthPlayed(data, period.key)) return NOT_AVAILABLE;
  const spent = new Map<string, number>();
  for (const t of data.transactions) {
    if (!t.date.startsWith(period.key)) continue;
    for (const p of partsOf(t)) {
      if (counted.has(p.categoryId)) {
        spent.set(p.categoryId, (spent.get(p.categoryId) ?? 0) + p.amountCents);
      }
    }
  }
  let under = 0;
  for (const [id, limit] of counted) if ((spent.get(id) ?? 0) <= limit) under++;
  return { current: under, target: counted.size };
}

/** Variable spending is lower than in the previous month; unavailable if either month cannot be judged. */
function beatLastMonthProgress(
  data: StoreData,
  _today: IsoDate,
  period: PeriodSpan,
): QuestProgress {
  const previous = addMonths(period.key, -1);
  if (!monthPlayed(data, period.key) || !monthPlayed(data, previous)) return NOT_AVAILABLE;
  const lower = bossStanding(data, period.key).spentCents < bossStanding(data, previous).spentCents;
  return { current: lower ? 1 : 0, target: 1 };
}

const PACE_DAYS = 20;

function daysOnPaceProgress(data: StoreData, today: IsoDate, period: PeriodSpan): QuestProgress {
  let count = 0;
  for (const day of keptDays(data, today)) if (day.startsWith(period.key)) count++;
  return { current: Math.min(PACE_DAYS, count), target: PACE_DAYS };
}

/**
 * Nobody's pocket money is below zero at the end of the month. History starts at
 * `POCKET_CARRY_START`; a month without pocket money entries or without a spend is not judged.
 */
function pocketProProgress(data: StoreData, _today: IsoDate, period: PeriodSpan): QuestProgress {
  const entries = data.pocketMoney ?? [];
  const spends = data.pocketSpends ?? [];
  if (
    period.key < POCKET_CARRY_START ||
    entries.length === 0 ||
    !spends.some((s) => s.date.startsWith(period.key))
  ) {
    return NOT_AVAILABLE;
  }
  const ok = entries.every(
    (e) =>
      e.amountCents +
        pocketCarryIn(e, spends, period.key) -
        pocketSpentBy(spends, e.id, period.key) >=
      0,
  );
  return { current: ok ? 1 : 0, target: 1 };
}

const HAT_TRICK_BOSSES = 3;

/** The longest run of defeated bosses in consecutive months, up to 3. */
function hatTrickProgress(data: StoreData): QuestProgress {
  const past = (data.game.pastBosses ?? [])
    .filter((b) => b.month >= RENEWING_FROM.slice(0, 7))
    .sort((a, b) => a.month.localeCompare(b.month));
  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const boss of past) {
    run = boss.defeated ? (previous === addMonths(boss.month, -1) && run > 0 ? run + 1 : 1) : 0;
    previous = boss.month;
    best = Math.max(best, run);
  }
  return { current: Math.min(HAT_TRICK_BOSSES, best), target: HAT_TRICK_BOSSES };
}

/** A run of at least this many kept days counts as a streak that the next missed day breaks. */
export const STREAK_TO_BREAK = 3;
export const COMEBACK_DAYS = 3;

/** After a streak of 3 kept days was broken, the longest run of kept days since, up to 3. */
function comebackProgress(data: StoreData, today: IsoDate): QuestProgress {
  const kept = keptDays(data, today);
  let first: IsoDate | null = null;
  let last: IsoDate | null = null;
  for (const d of kept) {
    if (d < RENEWING_FROM) continue;
    if (first === null || d < first) first = d;
    if (last === null || d > last) last = d;
  }
  let run = 0;
  let broken = false;
  let best = 0;
  if (first && last) {
    for (let day = first; day <= last; day = addDays(day, 1)) {
      if (kept.has(day)) {
        run++;
        if (broken) best = Math.max(best, run);
      } else {
        if (run >= STREAK_TO_BREAK) broken = true;
        run = 0;
      }
    }
  }
  return { current: Math.min(COMEBACK_DAYS, best), target: COMEBACK_DAYS };
}

export const QUESTS: readonly QuestDefinition[] = [
  {
    id: 'log-5-days',
    name: 'Five in a row',
    description: 'Stay within the daily pace on 5 days in a row.',
    rewardGold: 50,
    period: 'once',
    progress: (data, today) => ({
      current: Math.min(5, longestStreak(keptDays(data, today))),
      target: 5,
    }),
  },
  {
    id: 'dining-limit',
    name: 'Dining under control',
    description: 'Stay under the Dining limit until the month ends.',
    rewardGold: 100,
    period: 'once',
    progress: diningProgress,
  },
  {
    id: 'no-spend-weekend',
    name: 'No-spend weekend',
    description: 'Spend nothing on a whole Saturday and Sunday.',
    rewardGold: 75,
    period: 'once',
    progress: noSpendWeekendProgress,
  },
  {
    id: 'calm-days',
    name: 'Two calm days',
    description: 'Have at least 2 days this week without variable spending.',
    rewardGold: 40,
    period: 'weekly',
    progress: calmDaysProgress,
  },
  {
    id: 'early-warning',
    name: 'Early warning',
    description: 'End the week with a positive forecast for the month end.',
    rewardGold: 50,
    period: 'weekly',
    progress: earlyWarningProgress,
  },
  {
    id: 'perfect-month',
    name: 'Perfect month',
    description: 'Keep every variable budget under its limit for the whole month.',
    rewardGold: 120,
    period: 'monthly',
    progress: perfectMonthProgress,
  },
  {
    id: 'beat-last-month',
    name: 'Beat last month',
    description: 'Spend less from the variable budgets than in the previous month.',
    rewardGold: 80,
    period: 'monthly',
    progress: beatLastMonthProgress,
  },
  {
    id: 'days-on-pace',
    name: '20 days on pace',
    description: 'Stay within the daily pace on at least 20 days of the month.',
    rewardGold: 100,
    period: 'monthly',
    progress: daysOnPaceProgress,
  },
  {
    id: 'pocket-pro',
    name: 'Pocket money pro',
    description: "End the month with nobody's pocket money below zero.",
    rewardGold: 80,
    period: 'monthly',
    progress: pocketProProgress,
  },
  {
    id: 'hat-trick',
    name: 'Hat trick',
    description: 'Defeat the monthly boss 3 months in a row.',
    rewardGold: 200,
    period: 'once',
    progress: hatTrickProgress,
  },
  {
    id: 'comeback',
    name: 'Comeback',
    description: 'After a broken streak, stay within the daily pace on 3 days in a row again.',
    rewardGold: 100,
    period: 'once',
    progress: comebackProgress,
  },
];

/**
 * Every quest with its progress. A `once` quest completed earlier stays done at full progress.
 * A renewing quest shows the progress of the current period; the latest judged period (a week
 * after its booking delay, a month on the boss settle day) is paid once, as `<id>:<period>`.
 */
export function questStatuses(data: StoreData, today: IsoDate): QuestStatus[] {
  const completed = new Set(data.game.completedQuests);
  return QUESTS.map((quest) => {
    const current = currentPeriod(quest.period, today);
    if (!current) {
      const progress = quest.progress(data, today, ONCE_PERIOD);
      const was = completed.has(quest.id);
      const done = was || progress.current >= progress.target;
      return {
        ...quest,
        target: progress.target,
        current: was ? progress.target : progress.current,
        done,
        lastDone: false,
        periodKey: null,
        daysLeft: null,
        earnedKey: done && !was ? quest.id : null,
      };
    }
    const progress = quest.progress(data, today, current);
    const judged = judgedPeriod(quest.period, today);
    let lastDone = false;
    let earnedKey: string | null = null;
    if (judged) {
      const entry = completionKey(quest.id, judged);
      const result = quest.progress(data, today, judged);
      lastDone = completed.has(entry) || result.current >= result.target;
      if (lastDone && !completed.has(entry)) earnedKey = entry;
    }
    return {
      ...quest,
      ...progress,
      done: false,
      lastDone,
      periodKey: current.key,
      daysLeft: daysLeftInPeriod(current, today),
      earnedKey,
    };
  });
}

/** Display order of the period sections in the quests view. */
export const QUEST_PERIODS: readonly QuestPeriodKind[] = ['weekly', 'monthly', 'once'];

export interface QuestSection<T extends QuestStatus = QuestStatus> {
  period: QuestPeriodKind;
  /** Open quests, nearest to done first. */
  open: T[];
  /** Completed quests, shown collapsed. */
  done: T[];
}

const fraction = (q: QuestProgress) => (q.target > 0 ? q.current / q.target : 0);

/** Groups quests by period, open ones sorted by progress (highest first), done ones apart. */
export function questSections<T extends QuestStatus>(quests: readonly T[]): QuestSection<T>[] {
  return QUEST_PERIODS.map((period) => {
    const inPeriod = quests.filter((q) => (q.period ?? 'once') === period);
    return {
      period,
      open: inPeriod.filter((q) => !q.done).sort((a, b) => fraction(b) - fraction(a)),
      done: inPeriod.filter((q) => q.done),
    };
  }).filter((s) => s.open.length + s.done.length > 0);
}

/** The open quest closest to done, if it has any progress at all. */
export function closestToDone<T extends QuestStatus>(quests: readonly T[]): T | null {
  const open = quests.filter((q) => !q.done && q.current < q.target);
  const best = open.reduce<T | null>((a, b) => (a && fraction(a) >= fraction(b) ? a : b), null);
  return best && best.current > 0 ? best : null;
}

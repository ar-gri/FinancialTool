/** Calendar day as `YYYY-MM-DD`. */
export type IsoDate = string;

/** Calendar month as `YYYY-MM`. */
export type MonthKey = string;

/** Money is always an integer number of cents. */
export type Cents = number;

export interface Category {
  id: string;
  name: string;
  /** Single kanji or symbol shown in the category tile. */
  icon: string;
  /** CSS color, e.g. `#e3a63a`. */
  color: string;
  /**
   * Monthly spending limit of the current month and the months after it; `null` when the category
   * has no limit. Earlier months use `limitHistory` where it covers them.
   */
  monthlyLimitCents: Cents | null;
  /**
   * Limits that applied before the latest change, oldest first: each one applies to the months up
   * to and including its `until` that no earlier entry covers. Months after the last entry use
   * `monthlyLimitCents`. Missing means the limit never changed, or only before history was kept.
   */
  limitHistory?: LimitPeriod[];
  /** Carry the unspent part of last month's limit into this month; missing means off. */
  rollover?: boolean;
  /** Months up to and including this one get no carried-over amount; set by "reset carry-over". */
  rolloverResetMonth?: MonthKey;
  /** Share of the limit, in whole percent (50 to 99), from which the category is in the warning state; missing means 80. */
  warningPercent?: number;
  /** The budget is kept but shows no status and raises no warning. Missing means active. */
  paused?: boolean;
  /**
   * Whether the spend varies from day to day (groceries) and so counts toward the month-end forecast.
   * Fixed costs (rent, subscriptions) do not. Missing means variable, except for the default names
   * Rent and Subscriptions; see `isVariableCategory`.
   */
  variable?: boolean;
}

/** A limit that applied to the months up to and including `until`; see `Category.limitHistory`. */
export interface LimitPeriod {
  until: MonthKey;
  limitCents: Cents | null;
}

export type TransactionSource = 'manual' | 'import' | 'recurring';

/** One part of a split expense: the share of the amount that belongs to `categoryId`. */
export interface TransactionSplit {
  categoryId: string;
  /** Positive. */
  amountCents: Cents;
}

/** An expense. `amountCents` is positive. */
export interface Transaction {
  id: string;
  amountCents: Cents;
  /**
   * The category of the whole expense. With `splits` it is the category of the largest part, so
   * app versions that do not know splits still file the expense under one category.
   */
  categoryId: string;
  /**
   * Two or more parts whose amounts add up to `amountCents`. Missing means the whole amount
   * belongs to `categoryId`. Files saved before splits have none; a value whose parts do not add
   * up is ignored (see `partsOf`). An older app version that changes `categoryId` leaves `splits` as they are, so that edit does not take effect here.
   */
  splits?: TransactionSplit[];
  date: IsoDate;
  note: string;
  /** Purpose text of a synced bank booking, shown below the note; missing on other entries. */
  purpose?: string;
  /** Path of the receipt file, if one was attached. */
  receipt?: string;
  source: TransactionSource;
  /** Bank reference of a synced transaction; used to skip it when it comes again. */
  externalId?: string;
  /** The user chose the category or the split by hand (not a rule or keyword); missing otherwise. */
  categorizedByUser?: boolean;
}

/** Money received, synced from the bank or added by hand. Kept apart from expenses: budgets ignore it. */
export interface Deposit {
  id: string;
  amountCents: Cents;
  date: IsoDate;
  /** Sender as shown in the statement. */
  payee: string;
  /** Purpose text of a synced bank booking; missing on manual income. */
  purpose?: string;
  /** Bank reference; used to skip the deposit when it comes again. Missing on manual income. */
  externalId?: string;
  /** Category the user gave the income; missing when it has none. */
  categoryId?: string;
}

export type ReflectionStatus = 'done' | 'skipped';

/** The month-end reflection of one month (Kakeibo); `id` is the month key, so there is one per month. */
export interface Reflection {
  id: MonthKey;
  status: ReflectionStatus;
  /** Money the user had that month, as entered in step 1. */
  incomeCents?: Cents;
  savingsGoalCents?: Cents;
  /** Amount saved, as confirmed by the user. */
  savedCents?: Cents;
  /** Id of the transaction named the biggest unplanned expense. */
  biggestExpenseId?: string;
  /** Why a budget went over. */
  overBudgetNote?: string;
  /** The one goal for the following month. */
  nextGoal?: string;
  /** Quiz answers: what the user guessed they spent, by category id. Missing in older reflections. */
  guesses?: Record<string, Cents>;
  /** How the user felt about the month, 1 (bad) to 5 (great). Missing in older reflections. */
  mood?: ReflectionMood;
  updatedAt: IsoDate;
}

export type ReflectionMood = 1 | 2 | 3 | 4 | 5;

/** `months` repeats every `everyMonths` months; `quarterly` is the same as every 3 months. */
export type RecurrenceInterval = 'monthly' | 'quarterly' | 'yearly' | 'months';

export interface RecurringItem {
  id: string;
  name: string;
  amountCents: Cents;
  categoryId: string;
  interval: RecurrenceInterval;
  /** Months between bookings, 2 or more; only used for `months`. */
  everyMonths?: number;
  /** Day of the month, 1 to 31, on which the item is booked. */
  dayOfMonth: number;
  /** Month of the year, 1 to 12; only used for `yearly`. */
  month?: number;
  /** Next due date. */
  nextDue: IsoDate;
  paused: boolean;
}

/** A category's monthly limit, derived from `Category.monthlyLimitCents` (not stored separately). */
export interface BudgetLimit {
  categoryId: string;
  limitCents: Cents;
}

/** A person's fixed monthly pocket money. Each person has their own balance; all entries together count as one spending category. */
export interface PocketMoneyEntry {
  id: string;
  /** Who gets it, for example `Anna`. */
  name: string;
  /** Paid every month. */
  amountCents: Cents;
}

/** Money a person took from the pocket money, entered by hand. It is not linked to any transaction. */
export interface PocketMoneySpend {
  id: string;
  amountCents: Cents;
  date: IsoDate;
  /** Id of the pocket money entry it was taken from; missing in spends saved before pocket money was split per person. */
  pocketId?: string;
  /** What it was spent on, for example `Game X`. */
  note: string;
}

export type EquipSlot = 'head' | 'face' | 'neck' | 'body';

export interface GameState {
  /** Frozen since gold replaced it: kept as a read-only stat, nothing earns or unlocks with it. */
  xp: number;
  /** Frozen with `xp`. */
  level: number;
  /** Gold from before gold payouts were logged: half the old XP. Set once, never changes. */
  goldBase: number;
  /** All gold ever earned: `goldBase` plus every amount in `goldPaid`. The balance is this minus the prices of `boughtItems`. */
  goldEarned: number;
  /** Ids of items paid for with gold. Kept apart from `ownedItems` so sync cannot spend twice. */
  boughtItems: string[];
  /**
   * One-time gold payouts already made, key to amount (`quest:<key>`, `month:<month>`,
   * `boss:<month>`, `goal:<id>`, `streak:<start>:<days>`). Sync unites these by key, so gold earned
   * on two devices adds up and never pays twice.
   */
  goldPaid: Record<string, number>;
  /** Consecutive finished days with the variable spending within the daily pace. */
  streakDays: number;
  /** Ids of quests that were completed; a completed quest stays completed. */
  completedQuests: string[];
  /** Ids of unlocked badges. */
  badges: string[];
  /** Item ids the user owns: bought, won from a boss, or unlocked under the old rules. */
  ownedItems: string[];
  /** Owned items the user has not looked at yet; they carry a "new" dot. Missing in older files. */
  newItems?: string[];
  /** Equipped item id per slot; `null` when the slot is empty. `body` is missing in older files. */
  equipped: Omit<Record<EquipSlot, string | null>, 'body'> & { body?: string | null };
  boss: BossProgress | null;
  /** Earlier monthly bosses, oldest first; missing in files saved before the boss battle. */
  pastBosses?: PastBoss[];
  /** Months whose result gold was settled (paid or not earned); missing in older files. */
  settledMonths?: MonthKey[];
}

/** A finished month's boss with its outcome. */
export interface PastBoss {
  month: MonthKey;
  name: string;
  maxHp: number;
  defeated: boolean;
  /** Item id the boss dropped; only awarded when `defeated`. */
  rewardItem: string;
  /** The bonus gold for finishing at or below 90 % of the variable limits was paid; missing means no bonus. */
  bonusPaid?: boolean;
}

/** Money the user moved to savings. */
export interface SavingsTransfer {
  id: string;
  amountCents: Cents;
  date: IsoDate;
  /** Id of the savings goal this transfer counts toward; missing when unassigned. */
  goalId?: string;
}

/** A savings goal. What has been saved is derived from the transfers assigned to it. */
export interface Goal {
  id: string;
  name: string;
  targetCents: Cents;
  /** Day by which the target should be reached; `null` for an open-ended goal. */
  targetDate: IsoDate | null;
}

export interface BossProgress {
  month: MonthKey;
  name: string;
  maxHp: number;
  hp: number;
  /** Item id awarded when the boss is defeated. */
  rewardItem: string;
  /** @deprecated No longer used; only present in files saved before the boss followed the variable budgets. */
  startedOn?: IsoDate;
  /** @deprecated A running boss is never defeated; the result is settled when it moves to `pastBosses`. */
  defeated?: boolean;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export type Language = 'en' | 'de';

export interface Settings {
  /** Total monthly budget across all categories. */
  monthlyBudgetCents: Cents;
  /** Color theme; missing in files saved before dark mode, which means `'system'`. */
  theme?: ThemePreference;
  /** UI language; missing means the browser language (German if it starts with `de`, else English). */
  language?: Language;
  /** Whether the user dismissed the first-run guide; missing in older files, which means not yet. */
  onboardingDismissed?: boolean;
  /** Days of bank history the comdirect sync asks for; missing means the user has not chosen yet (the view shows 90). */
  comdirectWindowDays?: number;
  /**
   * Whether the app keeps the comdirect session alive while it is closed or in the background.
   * Missing until the user answers the question after the first sign-in.
   */
  comdirectBackground?: boolean;
  /** Vibration for taps and game moments; missing means on. */
  haptics?: boolean;
  /** Reward sounds; missing means off. */
  sound?: boolean;
}

/** Legacy: rules look at the payee and the purpose whatever this says. New rules use `any`. */
export type RuleField = 'payee' | 'purpose' | 'any';

/** `text` found in the payee or the purpose (ignoring case) assigns `categoryId`. */
export interface CategoryRule {
  id: string;
  field: RuleField;
  text: string;
  categoryId: string;
}

export const STORE_VERSION = 1;

/** Everything persisted in the JSON file. */
export interface StoreData {
  version: typeof STORE_VERSION;
  categories: Category[];
  transactions: Transaction[];
  recurring: RecurringItem[];
  game: GameState;
  settings: Settings;
  /**
   * Legacy import rules: normalized payee to category id. Converted into `categoryRules` when the
   * data is loaded or imported, and not written any more.
   */
  importRules?: Record<string, string>;
  /**
   * Rules in priority order; the first match wins and beats the keywords. Missing means none.
   */
  categoryRules?: CategoryRule[];
  /**
   * Keywords per category id that categorize imported payees when no import rule matches. Ids of
   * deleted categories stay until the user resolves them. Missing in files saved before keywords,
   * which means the built-in defaults.
   */
  categoryKeywords?: Record<string, string[]>;
  /** Savings transfers; missing in files saved before the boss battle, which means none. */
  savingsTransfers?: SavingsTransfer[];
  /** Savings goals; missing in files saved before savings goals, which means none. */
  goals?: Goal[];
  /** Deposits synced from the bank; missing in files saved before the comdirect sync, which means none. */
  deposits?: Deposit[];
  /** Monthly pocket money per person; missing in files saved before pocket money, which means none. */
  pocketMoney?: PocketMoneyEntry[];
  /** Amounts spent from the pocket money; missing in files saved before they were tracked, which means none. */
  pocketSpends?: PocketMoneySpend[];
  /** Month-end reflections; missing in files saved before the reflection, which means none. */
  reflections?: Reflection[];
  /** Bank references of synced purchases the user deleted; the sync does not book them again. */
  dismissedBankRefs?: string[];
  /** Payee keys of proposed recurring costs the user dismissed; they are not proposed again. Synced between devices. */
  dismissedRecurring?: string[];
  /**
   * Expected cumulative spend in cents per day of a month (index 0 = day 1), by month key, so past
   * months still show forecast against actual. Written while the month is current; missing in
   * files saved before the forecast chart, which means none. Device-local for now: it is not part of the sync.
   */
  forecasts?: Record<MonthKey, Cents[]>;
}

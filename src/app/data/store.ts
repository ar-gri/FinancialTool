import { computed, effect, inject, Injectable, signal } from '@angular/core';
import {
  Category,
  CategoryRule,
  Cents,
  Deposit,
  GameState,
  Goal,
  IsoDate,
  MonthKey,
  PocketMoneyEntry,
  PocketMoneySpend,
  Reflection,
  RecurringItem,
  STORE_VERSION,
  SavingsTransfer,
  StoreData,
  Transaction,
  TransactionSplit,
} from './model';
import { toggleEquipped, WARDROBE_ITEMS } from '../game/items';
import { isoDay } from '../game/days';
import { GOLD_REFLECTION, goldBalance, migrateGame, reflectionKey } from '../game/gold';
import { addMonths, monthKeyOf } from './month';
import { withLimitFrom } from './selectors';
import {
  dueDates,
  firstDueFrom,
  isValidDueDate,
  MAX_EVERY_MONTHS,
  nextOccurrence,
  parseIsoDate,
} from './recurrence';
import { applyRules, findRule, RuleOffer, rulesFromLegacy } from '../import/rules';
import { defaultKeywords, keywordMatcher, normalizeKeyword } from './keywords';
import {
  hasSplit,
  isValidSplit,
  moveTransactionCategories,
  primaryCategoryOf,
  touchesCategory,
} from './split';
import { STORAGE } from './storage';
import { RecurringProposal } from './recurring-detect';

export type CategoryFields = Pick<Category, 'name' | 'icon' | 'color' | 'variable'>;

export type RuleFields = Pick<CategoryRule, 'field' | 'text' | 'categoryId'>;

/** Id of the rule that `Store.previewRule` appends; no stored rule has it. */
const PREVIEW_RULE_ID = '__preview__';

/** One stored entry a previewed rule would change. */
export interface RulePreviewEntry {
  id: string;
  payee: string;
  purpose?: string;
  amountCents: Cents;
  date: IsoDate;
}

/**
 * For each entry that a rule in `rules` decides (the first rule matching it) and whose category is
 * not that rule's yet: the entry's id, grouped by rule id.
 */
function pendingByRule(data: StoreData, rules: readonly CategoryRule[]): Map<string, string[]> {
  const byId = new Map(rules.map((r) => [r.id, r]));
  const known = new Set(data.categories.map((c) => c.id));
  const pending = new Map<string, string[]>();
  if (rules.length === 0) return pending;
  const visit = (id: string, categoryId: string | undefined, payee: string, purpose?: string) => {
    const rule = findRule(rules, { payee, purpose }, known);
    if (!rule || byId.get(rule.id)!.categoryId === categoryId) return;
    pending.set(rule.id, [...(pending.get(rule.id) ?? []), id]);
  };
  for (const t of data.transactions) {
    if (!hasSplit(t)) visit(t.id, t.categoryId, t.note, t.purpose);
  }
  for (const x of data.deposits ?? []) visit(x.id, x.categoryId, x.payee, x.purpose);
  return pending;
}

/** The expense without its split, for when its amount changes and the parts no longer fit. */
function withoutSplits(t: Transaction): Transaction {
  const { splits: _splits, ...rest } = t;
  return rest;
}

export type ExpenseFields = Pick<
  Transaction,
  'amountCents' | 'categoryId' | 'date' | 'note' | 'receipt'
>;

export type IncomeFields = Pick<Deposit, 'amountCents' | 'date'> & {
  categoryId: string | null;
  /** Shown as the payee; may be empty. */
  note: string;
};

/** The result of a change that can be taken back; `undo` restores what the change touched. */
export interface Reversible {
  /** How many entries the change touched. */
  count: number;
  /** Puts the touched entries back as they were. Entries edited since are left alone. */
  undo(): void;
}

/** A row accepted in the import preview. */
export interface ImportRow {
  amountCents: Cents;
  categoryId: string;
  date: string;
  /** The payee as shown in the statement; stored as the transaction note. */
  payee: string;
}

/** A booked bank transaction as the comdirect sync delivers it; outgoing amounts are negative. */
export interface BankRow {
  reference: string;
  bookingDate: string;
  amountCents: Cents;
  payee: string;
  /** Purpose text without field markers. */
  purpose?: string;
}

/** What `importBankTransactions` did with a batch. */
export interface BankImportResult {
  purchases: number;
  deposits: number;
  /** Purchases left out because no payee rule or `Other` category gave them a category. */
  needCategory: number;
  /** Purchases held back because they look like an entry the user made; see `resolveBankConflict`. */
  conflicts: BankConflict[];
}

/** A bank row that matches an entry without a bank reference (typed by hand or from a file). */
export interface BankConflict {
  row: BankRow;
  /** Whether the entry is an expense (negative bank row) or income (positive bank row). */
  kind: 'purchase' | 'income';
  /** Id of the user's entry it probably duplicates. */
  entryId: string;
}

/** What the user can do with a `BankConflict`. */
export type BankConflictChoice = 'keep-entry' | 'use-bank' | 'keep-both';

/** A bank purchase counts as the user's entry when the booking is at most this many days away. */
export const DUPLICATE_DAY_TOLERANCE = 3;

function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / 86_400_000;
}

/** Lower-cases and collapses whitespace so that payees compare equal across statements. */
export function normalizePayee(payee: string): string {
  return payee.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Moves the keywords of `from` to the end of those of `to`. */
function withKeywordsMoved(
  keywords: Record<string, string[]>,
  from: string,
  to: string,
): Record<string, string[]> {
  const { [from]: moved = [], ...rest } = keywords;
  return moved.length > 0 ? { ...rest, [to]: [...new Set([...(rest[to] ?? []), ...moved])] } : rest;
}

/** Names, lowercase, of the category that takes synced purchases without a payee rule. */
const FALLBACK_CATEGORY_NAMES = ['other', 'sonstiges'];

/** The last entry stands for the whole history the bank still serves (no bank keeps ten years of data online). */
export const COMDIRECT_ALL_WINDOW = 3650;
/** Day windows the user can choose for the comdirect sync. */
export const COMDIRECT_WINDOWS: readonly number[] = [30, 90, 365, COMDIRECT_ALL_WINDOW];
export const DEFAULT_COMDIRECT_WINDOW = 90;

/**
 * Turns the legacy `importRules` into payee rules after the existing ones and drops the legacy
 * field. Data without it is returned unchanged.
 */
export function withMigratedRules(data: StoreData): StoreData {
  if (!data.importRules) return data;
  const { importRules, ...rest } = data;
  return {
    ...rest,
    categoryRules: [...(data.categoryRules ?? []), ...rulesFromLegacy(importRules)],
  };
}

export type RecurringFields = Pick<
  RecurringItem,
  'name' | 'amountCents' | 'categoryId' | 'interval' | 'everyMonths' | 'nextDue'
>;

export function emptyGameState(): GameState {
  return {
    xp: 0,
    level: 1,
    goldBase: 0,
    goldEarned: 0,
    boughtItems: [],
    goldPaid: {},
    streakDays: 0,
    completedQuests: [],
    badges: [],
    ownedItems: [],
    equipped: { head: null, face: null, neck: null, body: null },
    boss: null,
    pastBosses: [],
  };
}

export function emptyData(): StoreData {
  return {
    version: STORE_VERSION,
    categories: [],
    transactions: [],
    recurring: [],
    game: emptyGameState(),
    settings: { monthlyBudgetCents: 0 },
  };
}

/**
 * The data a reset starts from: empty, or with the budgets of `data` kept. Budgets are the monthly
 * total and the category limits; limits live on categories, so the categories stay with them.
 */
export function resetData(data: StoreData, keepBudgets: boolean): StoreData {
  const empty = emptyData();
  if (!keepBudgets) return empty;
  return {
    ...empty,
    categories: data.categories,
    settings: { monthlyBudgetCents: data.settings.monthlyBudgetCents },
  };
}

@Injectable({ providedIn: 'root' })
export class Store {
  private readonly storage = inject(STORAGE);
  private readonly state = signal<StoreData>(emptyData());
  /** The data object last loaded from or written to storage; used to skip redundant saves. */
  private persisted: StoreData | null = null;
  private loaded = false;
  private paused = false;
  private saveCount = 0;
  private readonly failedSave = signal(false);
  private readonly isLoading = signal(false);

  /** True while `init` reads the stored data, so views show skeletons instead of empty content. */
  readonly loading = this.isLoading.asReadonly();

  /** True after the latest save failed and until a save succeeds or the user dismisses it. */
  readonly saveFailed = this.failedSave.asReadonly();

  readonly data = this.state.asReadonly();
  readonly categories = computed(() => this.state().categories);
  readonly transactions = computed(() => this.state().transactions);
  readonly recurring = computed(() => this.state().recurring);
  readonly game = computed(() => this.state().game);
  readonly settings = computed(() => this.state().settings);
  readonly savingsTransfers = computed(() => this.state().savingsTransfers ?? []);
  readonly goals = computed(() => this.state().goals ?? []);
  readonly dismissedRecurring = computed(() => this.state().dismissedRecurring ?? []);
  readonly pocketMoney = computed(() => this.state().pocketMoney ?? []);
  readonly forecasts = computed(() => this.state().forecasts ?? {});
  readonly pocketSpends = computed(() => this.state().pocketSpends ?? []);
  readonly reflections = computed(() => this.state().reflections ?? []);
  readonly deposits = computed(() => this.state().deposits ?? []);
  /** `undefined` until the user decided; the comdirect view asks after the first sign-in. */
  readonly comdirectBackground = computed(() => this.state().settings.comdirectBackground);
  readonly comdirectWindowDays = computed(
    () => this.state().settings.comdirectWindowDays ?? DEFAULT_COMDIRECT_WINDOW,
  );
  /**
   * Whether the user picked a window or pressed "Sync now"; until then nothing is booked. Data
   * that already holds synced rows counts as chosen, so users of the old 90-day default keep syncing.
   */
  readonly comdirectWindowChosen = computed(() => {
    const d = this.state();
    return (
      d.settings.comdirectWindowDays !== undefined ||
      d.transactions.some((t) => t.externalId !== undefined) ||
      (d.deposits ?? []).some((i) => i.externalId !== undefined)
    );
  });
  readonly categoryRules = computed(() => this.state().categoryRules ?? []);
  /** Keywords per category id; the built-in defaults until the user first changes them. */
  readonly categoryKeywords = computed(
    () => this.state().categoryKeywords ?? defaultKeywords(this.state().categories),
  );
  /** Keywords whose category was deleted, waiting for the user to remove or reassign them. */
  readonly orphanKeywords = computed(() => {
    const known = new Set(this.state().categories.map((c) => c.id));
    return Object.entries(this.categoryKeywords())
      .filter(([id]) => !known.has(id))
      .flatMap(([, words]) => words);
  });

  private readonly month = signal<MonthKey>(monthKeyOf(new Date()));
  /** The month all month-based views show. Not persisted: every start begins at the current month. */
  readonly selectedMonth = this.month.asReadonly();

  constructor() {
    // Effects run once per change-detection flush, so several updates in a row cause one save.
    effect(() => {
      const data = this.state();
      if (!this.loaded || this.paused || data === this.persisted) return;
      this.persisted = data;
      const attempt = ++this.saveCount;
      this.storage.save(data).then(
        () => {
          // An older save finishing late must not hide the failure of a newer one.
          if (attempt === this.saveCount) this.failedSave.set(false);
        },
        (err) => {
          console.error('Saving failed', err);
          if (attempt === this.saveCount) this.failedSave.set(true);
        },
      );
    });
  }

  /** Hides the save error until the next save fails. */
  dismissSaveError(): void {
    this.failedSave.set(false);
  }

  /**
   * Loads the stored data. Call once at startup, before the first view renders.
   * When nothing is stored, the store starts empty; the welcome guide offers the categories.
   */
  async init(): Promise<void> {
    let stored: StoreData | null;
    this.isLoading.set(true);
    try {
      stored = await this.storage.load();
    } catch (err) {
      // Start empty so the app still opens, but never save: that would overwrite the unreadable file.
      console.error('Loading failed, changes will not be saved', err);
      this.isLoading.set(false);
      return;
    }
    const loaded = stored ?? emptyData();
    // Files saved before quests and badges existed lack those fields.
    const data: StoreData = stored
      ? withMigratedRules({
          ...loaded,
          game: migrateGame(emptyGameState(), loaded, isoDay(new Date())),
        })
      : loaded;
    // A fresh store stays unpersisted so the effect writes it to disk.
    this.persisted = stored ? data : null;
    this.state.set(data);
    this.loaded = true;
    this.isLoading.set(false);
  }

  /** Stops writing to storage, for example while the stored data is being deleted. */
  pauseSaving(): void {
    this.paused = true;
  }

  /** Writes the current data again after `pauseSaving`, including changes made meanwhile. */
  resumeSaving(): void {
    this.paused = false;
    this.persisted = null;
    this.state.update((d) => ({ ...d }));
  }

  /**
   * Replaces everything in memory with `data` (empty by default) after the stored data was deleted,
   * and resumes saving. The data is written again, like on a first start.
   */
  reset(data: StoreData = emptyData()): void {
    this.paused = false;
    // The unreadable file of a failed load is gone too, so saving is safe again.
    this.loaded = true;
    this.persisted = null;
    this.month.set(monthKeyOf(new Date()));
    this.state.set(data);
  }

  /**
   * Swaps in data from an import. Saving writes it like any other change. Files saved before the
   * game state grew lack some of its fields, so they are filled in as `init` does.
   */
  replaceData(data: StoreData): void {
    this.state.set(
      withMigratedRules({ ...data, game: migrateGame(emptyGameState(), data, isoDay(new Date())) }),
    );
  }

  /** Moves the selected month by `delta` months; years roll over (2026-12 + 1 = 2027-01). */
  stepMonth(delta: number): void {
    this.month.update((key) => addMonths(key, delta));
  }

  /** Jumps to `key`, e.g. from the month picker or back to the current month. */
  selectMonth(key: MonthKey): void {
    this.month.set(key);
  }

  update(recipe: (data: StoreData) => StoreData): void {
    this.state.update(recipe);
  }

  /** Wears or takes off an owned wardrobe item; does nothing for an item that is not owned. */
  toggleItem(id: string): void {
    this.update((d) => {
      const game = toggleEquipped(d.game, id);
      return game === d.game ? d : { ...d, game };
    });
  }

  /**
   * Buys a wardrobe item with gold. Returns `false`, changing nothing, for an unknown, boss-only
   * or already owned item or when the gold does not cover the price.
   */
  buyItem(id: string): boolean {
    const price = WARDROBE_ITEMS.find((i) => i.id === id)?.price;
    const game = this.state().game;
    if (price === undefined || game.ownedItems.includes(id) || goldBalance(game) < price) {
      return false;
    }
    this.update((d) => ({
      ...d,
      game: {
        ...d.game,
        ownedItems: [...d.game.ownedItems, id],
        boughtItems: [...d.game.boughtItems, id],
      },
    }));
    return true;
  }

  /** Wears an owned item; unlike `toggleItem` it never takes the item off. */
  wearItem(id: string): void {
    const slot = WARDROBE_ITEMS.find((i) => i.id === id)?.slot;
    if (slot && this.state().game.equipped[slot] !== id) this.toggleItem(id);
  }

  /** Clears the "new" dot of `ids`, or of every item when none are given. */
  markItemsSeen(ids?: readonly string[]): void {
    this.update((d) => {
      const fresh = d.game.newItems ?? [];
      const rest = ids ? fresh.filter((id) => !ids.includes(id)) : [];
      return rest.length === fresh.length ? d : { ...d, game: { ...d.game, newItems: rest } };
    });
  }

  /** Whether another category (not `exceptId`) has this name, ignoring case and outer spaces. */
  isCategoryNameTaken(name: string, exceptId?: string): boolean {
    const wanted = name.trim().toLowerCase();
    return this.state().categories.some(
      (c) => c.id !== exceptId && c.name.trim().toLowerCase() === wanted,
    );
  }

  /**
   * Appends a category and returns its id; `null` (nothing added) when the name is blank or
   * another category already has it.
   */
  addCategory(fields: CategoryFields): string | null {
    const name = fields.name.trim();
    if (!name || this.isCategoryNameTaken(name)) return null;
    const id = crypto.randomUUID();
    const category: Category = { ...fields, name, id, monthlyLimitCents: null };
    this.update((d) => {
      if (!d.categoryKeywords) return { ...d, categories: [...d.categories, category] };
      // Once the keywords are stored, a new category gets the defaults of its name too.
      const taken = new Set(Object.values(d.categoryKeywords).flat());
      const fresh = (defaultKeywords([category])[id] ?? []).filter((w) => !taken.has(w));
      return {
        ...d,
        categories: [...d.categories, category],
        categoryKeywords:
          fresh.length > 0 ? { ...d.categoryKeywords, [id]: fresh } : d.categoryKeywords,
      };
    });
    return id;
  }

  /**
   * Changes name, icon, color and cost type; id and monthly limit stay. Returns false, changing nothing,
   * when the name is blank or another category has it, or the id is unknown.
   */
  updateCategory(id: string, fields: CategoryFields): boolean {
    const name = fields.name.trim();
    if (!name || this.isCategoryNameTaken(name, id)) return false;
    if (!this.state().categories.some((c) => c.id === id)) return false;
    this.update((d) => ({
      ...d,
      categories: d.categories.map((c) => (c.id === id ? { ...c, ...fields, name } : c)),
      // Defaults are linked by name, so store them under the old names before a rename.
      categoryKeywords: d.categoryKeywords ?? defaultKeywords(d.categories),
    }));
    return true;
  }

  /**
   * Sets or, with `null`, removes a category's monthly limit for `from` (the current month by
   * default) and the months after it; earlier months keep the limit they had. Returns false,
   * changing nothing, when the id is unknown or the limit is not a positive whole number of cents.
   */
  setCategoryLimit(
    id: string,
    limitCents: Cents | null,
    from: MonthKey = monthKeyOf(new Date()),
  ): boolean {
    if (limitCents !== null && !(Number.isInteger(limitCents) && limitCents > 0)) return false;
    if (!this.state().categories.some((c) => c.id === id)) return false;
    this.update((d) => ({
      ...d,
      categories: d.categories.map((c) => (c.id === id ? withLimitFrom(c, limitCents, from) : c)),
    }));
    return true;
  }

  /** Turns rollover of unspent budget on or off. Returns false when the id is unknown. */
  setCategoryRollover(id: string, rollover: boolean): boolean {
    if (!this.state().categories.some((c) => c.id === id)) return false;
    this.update((d) => ({
      ...d,
      categories: d.categories.map((c) => (c.id === id ? { ...c, rollover } : c)),
    }));
    return true;
  }

  /** Marks a category as variable (counts toward the forecast) or fixed. Returns false when the id is unknown. */
  setCategoryVariable(id: string, variable: boolean): boolean {
    return this.patchCategory(id, { variable });
  }

  /** Pauses or resumes a budget: paused shows no status and raises no warning. Returns false when the id is unknown. */
  setCategoryPaused(id: string, paused: boolean): boolean {
    return this.patchCategory(id, { paused });
  }

  /**
   * Sets the warning share in whole percent, 50 to 99; `null` restores the default.
   * Returns false, changing nothing, for an unknown id or a value outside the range.
   */
  setCategoryWarningPercent(id: string, percent: number | null): boolean {
    if (percent !== null && !(Number.isInteger(percent) && percent >= 50 && percent <= 99)) {
      return false;
    }
    return this.patchCategory(id, { warningPercent: percent ?? undefined });
  }

  /** Drops the carried-over amount for `month` and earlier. Returns false when the id is unknown. */
  resetCategoryRollover(id: string, month: MonthKey): boolean {
    return this.patchCategory(id, { rolloverResetMonth: month });
  }

  private patchCategory(id: string, fields: Partial<Category>): boolean {
    if (!this.state().categories.some((c) => c.id === id)) return false;
    this.update((d) => ({
      ...d,
      categories: d.categories.map((c) => (c.id === id ? { ...c, ...fields } : c)),
    }));
    return true;
  }

  /**
   * Deletes a category. Its transactions and recurring items move to `moveToId`, which is
   * required when any exist. Returns false, changing nothing, when the id is unknown, it is the
   * last category, or `moveToId` is missing, unknown or the deleted category itself. With
   * `moveRules`, the payee rules and keywords of the category move to `moveToId` too; otherwise
   * the rules are dropped and the keywords stay behind as orphans.
   */
  deleteCategory(id: string, moveToId?: string, moveRules = false): boolean {
    const d = this.state();
    if (d.categories.length < 2 || !d.categories.some((c) => c.id === id)) return false;
    const used =
      d.transactions.some((t) => touchesCategory(t, id) || t.categoryId === id) ||
      d.recurring.some((r) => r.categoryId === id) ||
      (d.deposits ?? []).some((x) => x.categoryId === id);
    if (used && (!moveToId || moveToId === id || !d.categories.some((c) => c.id === moveToId))) {
      return false;
    }
    const move = <T extends { categoryId?: string }>(item: T): T =>
      moveToId && item.categoryId === id ? { ...item, categoryId: moveToId } : item;
    this.update((data) => ({
      ...data,
      categories: data.categories.filter((c) => c.id !== id),
      transactions: moveToId
        ? data.transactions.map((t) => moveTransactionCategories(t, new Map([[id, moveToId]])))
        : data.transactions,
      recurring: data.recurring.map(move),
      ...(data.deposits ? { deposits: data.deposits.map(move) } : {}),
      categoryRules:
        moveRules && moveToId
          ? (data.categoryRules ?? []).map(move)
          : (data.categoryRules ?? []).filter((r) => r.categoryId !== id),
      // Without `moveRules` the keywords stay under the deleted id; `orphanKeywords` lists them.
      categoryKeywords:
        moveRules && moveToId
          ? withKeywordsMoved(
              data.categoryKeywords ?? defaultKeywords(data.categories),
              id,
              moveToId,
            )
          : (data.categoryKeywords ?? defaultKeywords(data.categories)),
    }));
    return true;
  }

  /**
   * Adds a keyword to a category. Returns false, changing nothing, when the word is blank, the
   * category is unknown, or the word already belongs to a category (also a deleted one).
   */
  addKeyword(categoryId: string, word: string): boolean {
    const w = normalizeKeyword(word);
    if (!w || !this.state().categories.some((c) => c.id === categoryId)) return false;
    if (this.hasKeyword(w)) return false;
    this.setKeywords((k) => ({ ...k, [categoryId]: [...(k[categoryId] ?? []), w] }));
    return true;
  }

  /**
   * Replaces a keyword of a category in place. Returns false, changing nothing, when the old word
   * is not in the category, the new one is blank, or the new one already belongs to another entry.
   */
  updateKeyword(categoryId: string, oldWord: string, newWord: string): boolean {
    const from = normalizeKeyword(oldWord);
    const to = normalizeKeyword(newWord);
    if (!to || !(this.categoryKeywords()[categoryId] ?? []).includes(from)) return false;
    if (to !== from && this.hasKeyword(to)) return false;
    this.setKeywords((k) => ({
      ...k,
      [categoryId]: k[categoryId].map((w) => (w === from ? to : w)),
    }));
    return true;
  }

  /** Removes a keyword from a category; false when it is not there. */
  removeKeyword(categoryId: string, word: string): boolean {
    const w = normalizeKeyword(word);
    if (!(this.categoryKeywords()[categoryId] ?? []).includes(w)) return false;
    this.setKeywords((k) => ({ ...k, [categoryId]: k[categoryId].filter((x) => x !== w) }));
    return true;
  }

  /** Deletes all keywords of deleted categories. Returns how many were removed. */
  removeOrphanKeywords(): number {
    const count = this.orphanKeywords().length;
    if (count > 0) this.setKeywords((k) => this.withoutOrphans(k));
    return count;
  }

  /**
   * Moves all keywords of deleted categories to `categoryId`. Returns how many moved; 0, changing
   * nothing, when the category is unknown.
   */
  moveOrphanKeywords(categoryId: string): number {
    const moved = this.orphanKeywords();
    if (moved.length === 0 || !this.state().categories.some((c) => c.id === categoryId)) return 0;
    this.setKeywords((k) => ({
      ...this.withoutOrphans(k),
      [categoryId]: [...(k[categoryId] ?? []), ...moved],
    }));
    return moved.length;
  }

  /**
   * Takes one keyword of a deleted category out of the list: into `categoryId`, or removed when
   * that is `null`. Returns false, changing nothing, when the word is not an orphan or the
   * category is unknown.
   */
  assignOrphanKeyword(word: string, categoryId: string | null): boolean {
    const w = normalizeKeyword(word);
    if (!this.orphanKeywords().includes(w)) return false;
    if (categoryId !== null && !this.state().categories.some((c) => c.id === categoryId)) {
      return false;
    }
    const known = new Set(this.state().categories.map((c) => c.id));
    this.setKeywords((k) => {
      const next = Object.fromEntries(
        Object.entries(k)
          .map(([id, words]) => [id, known.has(id) ? words : words.filter((x) => x !== w)] as const)
          .filter(([id, words]) => known.has(id) || words.length > 0),
      );
      return categoryId ? { ...next, [categoryId]: [...(next[categoryId] ?? []), w] } : next;
    });
    return true;
  }

  private hasKeyword(word: string): boolean {
    return Object.values(this.categoryKeywords()).some((words) => words.includes(word));
  }

  private withoutOrphans(keywords: Record<string, string[]>): Record<string, string[]> {
    const known = new Set(this.state().categories.map((c) => c.id));
    return Object.fromEntries(Object.entries(keywords).filter(([id]) => known.has(id)));
  }

  private setKeywords(
    recipe: (current: Record<string, string[]>) => Record<string, string[]>,
  ): void {
    this.update((d) => ({
      ...d,
      categoryKeywords: recipe(
        Object.fromEntries(
          Object.entries(d.categoryKeywords ?? defaultKeywords(d.categories)).map(([id, w]) => [
            id,
            [...w],
          ]),
        ),
      ),
    }));
  }

  /**
   * Appends a manual (cash) expense and returns its id. Returns `null`, adding nothing, when the amount
   * is not a positive whole number of cents or the category does not exist.
   */
  addTransaction(fields: ExpenseFields): string | null {
    const { amountCents, categoryId } = fields;
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return null;
    if (!this.state().categories.some((c) => c.id === categoryId)) return null;
    const id = crypto.randomUUID();
    const transaction: Transaction = { ...fields, note: fields.note.trim(), id, source: 'manual' };
    this.update((d) => ({ ...d, transactions: [...d.transactions, transaction] }));
    return id;
  }

  /**
   * Divides an expense over several categories, or takes the split back with `null`. The parts
   * must add up to the amount of the expense and use known categories. The expense then belongs
   * to the category of its largest part. Returns `false`, changing nothing, when the expense or a
   * category is unknown or the parts are not a valid split. Taking a split back puts the whole
   * amount into the category of the largest part.
   */
  splitTransaction(id: string, parts: readonly TransactionSplit[] | null): boolean {
    const target = this.state().transactions.find((t) => t.id === id);
    if (!target) return false;
    if (parts === null) {
      if (!target.splits) return false;
      this.update((d) => ({
        ...d,
        transactions: d.transactions.map((t) => {
          if (t.id !== id) return t;
          const { splits: _removed, ...rest } = t;
          return rest;
        }),
      }));
      return true;
    }
    const known = new Set(this.state().categories.map((c) => c.id));
    if (!isValidSplit(target.amountCents, parts) || !parts.every((p) => known.has(p.categoryId))) {
      return false;
    }
    const splits = parts.map((p) => ({ categoryId: p.categoryId, amountCents: p.amountCents }));
    this.update((d) => ({
      ...d,
      transactions: d.transactions.map((t) =>
        t.id === id
          ? { ...t, categoryId: primaryCategoryOf(splits), splits, categorizedByUser: true }
          : t,
      ),
    }));
    return true;
  }

  /**
   * Appends manual income and returns its id. Returns `null`, adding nothing, when the amount is
   * not a positive whole number of cents, the date is not `YYYY-MM-DD`, or a given category does
   * not exist. Income earns no XP and counts toward no budget.
   */
  addIncome(fields: IncomeFields): string | null {
    const { amountCents, categoryId, date, note } = fields;
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    if (categoryId !== null && !this.state().categories.some((c) => c.id === categoryId)) {
      return null;
    }
    const id = crypto.randomUUID();
    const deposit: Deposit = {
      id,
      amountCents,
      date,
      payee: note.trim(),
      ...(categoryId !== null ? { categoryId } : {}),
    };
    this.update((d) => ({ ...d, deposits: [...(d.deposits ?? []), deposit] }));
    return id;
  }

  /**
   * Moves the transactions and income with these ids to `categoryId` in one update. Returns the
   * number of entries that changed; 0, changing nothing, when the category is unknown. It
   * teaches no rule; the view offers one (see `addRule`).
   */
  setTransactionsCategory(ids: readonly string[], categoryId: string): number {
    return this.recategorizeReversibly(ids, categoryId)?.count ?? 0;
  }

  /**
   * Like `setTransactionsCategory`, but returns how to take the change back, or `null` when
   * nothing changed. Undoing moves an entry back only while it still has the new category.
   */
  recategorizeReversibly(ids: readonly string[], categoryId: string): Reversible | null {
    if (!this.state().categories.some((c) => c.id === categoryId)) return null;
    const wanted = new Set(ids);
    const hit = (
      t: Pick<Transaction, 'id' | 'amountCents' | 'splits'> & { categoryId?: string | null },
    ) => wanted.has(t.id) && t.categoryId !== categoryId && !hasSplit(t);
    const data = this.state();
    const before = new Map<string, string | null | undefined>();
    const wasCategorized = new Set(
      data.transactions.filter((t) => t.categorizedByUser).map((t) => t.id),
    );
    for (const t of [...data.transactions, ...(data.deposits ?? [])])
      if (hit(t)) before.set(t.id, t.categoryId);
    if (before.size === 0) return null;
    this.update((d) => ({
      ...d,
      transactions: d.transactions.map((t) =>
        hit(t) ? { ...t, categoryId, categorizedByUser: true } : t,
      ),
      ...(d.deposits
        ? { deposits: d.deposits.map((x) => (hit(x) ? { ...x, categoryId } : x)) }
        : {}),
    }));
    const back = <T extends { id: string; categoryId?: string | null }>(t: T): T => {
      if (!before.has(t.id) || t.categoryId !== categoryId) return t;
      const { categoryId: _moved, ...rest } = t;
      const previous = before.get(t.id);
      const restored = previous === undefined ? rest : { ...rest, categoryId: previous };
      if (wasCategorized.has(t.id)) return restored as T;
      const { categorizedByUser: _flag, ...unflagged } = restored as T & {
        categorizedByUser?: boolean;
      };
      return unflagged as unknown as T;
    };
    return {
      count: before.size,
      undo: () =>
        this.update((d) => ({
          ...d,
          transactions: d.transactions.map(back),
          ...(d.deposits ? { deposits: d.deposits.map(back) } : {}),
        })),
    };
  }

  /**
   * Deletes the transactions and income with these ids in one update and returns how many were
   * removed. Bank references of deleted synced entries are remembered so the sync skips them.
   */
  deleteTransactions(ids: readonly string[]): number {
    return this.deleteReversibly(ids)?.count ?? 0;
  }

  /**
   * Like `deleteTransactions`, but returns how to take the deletion back, or `null` when nothing
   * matched. Undoing puts the entries back whole, with their receipts, at their old positions and
   * lets the sync book their bank references again.
   */
  deleteReversibly(ids: readonly string[]): Reversible | null {
    const wanted = new Set(ids);
    const data = this.state();
    const take = <T extends { id: string }>(list: readonly T[]) =>
      list.flatMap((value, index) => (wanted.has(value.id) ? [{ index, value }] : []));
    const transactions = take(data.transactions);
    const deposits = take(data.deposits ?? []);
    const count = transactions.length + deposits.length;
    if (count === 0) return null;
    const refs = [...transactions, ...deposits]
      .map((e) => e.value.externalId)
      .filter((r): r is string => !!r);
    this.update((d) => ({
      ...d,
      transactions: d.transactions.filter((t) => !wanted.has(t.id)),
      ...(d.deposits ? { deposits: d.deposits.filter((x) => !wanted.has(x.id)) } : {}),
      ...(refs.length > 0 ? { dismissedBankRefs: [...(d.dismissedBankRefs ?? []), ...refs] } : {}),
    }));
    const putBack = <T extends { id: string }>(
      list: readonly T[],
      entries: readonly { index: number; value: T }[],
    ): T[] => {
      const next = [...list];
      const present = new Set(next.map((x) => x.id));
      for (const { index, value } of entries)
        if (!present.has(value.id)) next.splice(Math.min(index, next.length), 0, value);
      return next;
    };
    return {
      count,
      undo: () =>
        this.update((d) => {
          const left = [...refs];
          const dismissed = (d.dismissedBankRefs ?? []).filter((r) => {
            const at = left.indexOf(r);
            if (at < 0) return true;
            left.splice(at, 1);
            return false;
          });
          return {
            ...d,
            transactions: putBack(d.transactions, transactions),
            ...(deposits.length > 0 || d.deposits
              ? { deposits: putBack(d.deposits ?? [], deposits) }
              : {}),
            ...(d.dismissedBankRefs ? { dismissedBankRefs: dismissed } : {}),
          };
        }),
    };
  }

  /**
   * Records money moved to savings on `date`, optionally counting toward `goalId`, and returns its
   * id. Returns `null`, adding nothing, when the amount is not a positive whole number of cents or
   * the goal is unknown.
   */
  addSavingsTransfer(amountCents: Cents, date: IsoDate, goalId?: string): string | null {
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return null;
    if (goalId !== undefined && !this.hasGoal(goalId)) return null;
    const id = crypto.randomUUID();
    const transfer: SavingsTransfer =
      goalId === undefined ? { id, amountCents, date } : { id, amountCents, date, goalId };
    this.update((d) => ({ ...d, savingsTransfers: [...(d.savingsTransfers ?? []), transfer] }));
    return id;
  }

  /**
   * Assigns a savings transfer to a goal, or with `null` removes the assignment. Returns false,
   * changing nothing, when the transfer or the goal is unknown.
   */
  assignTransfer(transferId: string, goalId: string | null): boolean {
    if (goalId !== null && !this.hasGoal(goalId)) return false;
    if (!this.savingsTransfers().some((t) => t.id === transferId)) return false;
    this.update((d) => ({
      ...d,
      savingsTransfers: (d.savingsTransfers ?? []).map((t) => {
        if (t.id !== transferId) return t;
        const { goalId: _old, ...rest } = t;
        return goalId === null ? rest : { ...rest, goalId };
      }),
    }));
    return true;
  }

  /**
   * Adds a savings goal and returns its id. Returns `null`, adding nothing, when the name is blank,
   * the target is not a positive whole number of cents, or the date is not a valid day.
   */
  addGoal(name: string, targetCents: Cents, targetDate: IsoDate | null): string | null {
    const trimmed = name.trim();
    if (!trimmed || !Number.isSafeInteger(targetCents) || targetCents <= 0) return null;
    if (targetDate !== null && !isValidDueDate(targetDate)) return null;
    const id = crypto.randomUUID();
    const goal: Goal = { id, name: trimmed, targetCents, targetDate };
    this.update((d) => ({ ...d, goals: [...(d.goals ?? []), goal] }));
    return id;
  }

  /** Deletes a goal; its transfers stay and become unassigned. Returns false for an unknown id. */
  removeGoal(id: string): boolean {
    if (!this.hasGoal(id)) return false;
    this.update((d) => ({
      ...d,
      goals: (d.goals ?? []).filter((g) => g.id !== id),
      savingsTransfers: (d.savingsTransfers ?? []).map((t) => {
        if (t.goalId !== id) return t;
        const { goalId: _old, ...rest } = t;
        return rest;
      }),
    }));
    return true;
  }

  /**
   * Adds a person's monthly pocket money and returns its id. Returns `null`, adding nothing, when
   * the name is blank or the amount is not a positive whole number of cents.
   */
  addPocketMoney(name: string, amountCents: Cents): string | null {
    const trimmed = name.trim();
    if (!trimmed || !Number.isSafeInteger(amountCents) || amountCents <= 0) return null;
    const id = crypto.randomUUID();
    const entry: PocketMoneyEntry = { id, name: trimmed, amountCents };
    this.update((d) => ({ ...d, pocketMoney: [...(d.pocketMoney ?? []), entry] }));
    return id;
  }

  /** Changes the amount of an entry. Returns false for an unknown id or an invalid amount. */
  setPocketMoneyAmount(id: string, amountCents: Cents): boolean {
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return false;
    if (!this.pocketMoney().some((e) => e.id === id)) return false;
    this.update((d) => ({
      ...d,
      pocketMoney: (d.pocketMoney ?? []).map((e) => (e.id === id ? { ...e, amountCents } : e)),
    }));
    return true;
  }

  /** Deletes an entry. Returns false for an unknown id. */
  removePocketMoney(id: string): boolean {
    if (!this.pocketMoney().some((e) => e.id === id)) return false;
    this.update((d) => ({ ...d, pocketMoney: (d.pocketMoney ?? []).filter((e) => e.id !== id) }));
    return true;
  }

  /**
   * Records an amount spent from the pocket money and returns its id. Returns `null`, adding
   * nothing, when the amount is not a positive whole number of cents, the date is not `YYYY-MM-DD`
   * or `pocketId` names no pocket money entry. Without `pocketId` the spend belongs to no person.
   */
  addPocketSpend(
    amountCents: Cents,
    note: string,
    date: IsoDate,
    pocketId?: string,
  ): string | null {
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    if (pocketId !== undefined && !this.pocketMoney().some((e) => e.id === pocketId)) return null;
    const id = crypto.randomUUID();
    const spend: PocketMoneySpend = { id, amountCents, date, note: note.trim() };
    if (pocketId !== undefined) spend.pocketId = pocketId;
    this.update((d) => ({ ...d, pocketSpends: [...(d.pocketSpends ?? []), spend] }));
    return id;
  }

  /** Stores a month's reflection, replacing the one it already has. */
  saveReflection(reflection: Reflection): void {
    this.update((d) => ({
      ...d,
      reflections: [...(d.reflections ?? []).filter((r) => r.id !== reflection.id), reflection],
    }));
  }

  /**
   * Pays the gold for a finished reflection once per month; `goldPaid` remembers the month, so
   * reopening the reflection never pays again. Returns the gold paid now (0 when already paid).
   */
  payReflectionGold(month: MonthKey): number {
    const key = reflectionKey(month);
    if (key in this.state().game.goldPaid) return 0;
    this.update((d) => ({
      ...d,
      game: {
        ...d.game,
        goldPaid: { ...d.game.goldPaid, [key]: GOLD_REFLECTION },
        goldEarned: d.game.goldEarned + GOLD_REFLECTION,
      },
    }));
    return GOLD_REFLECTION;
  }

  /** Marks a month's reflection as skipped, so it is not offered again. */
  skipReflection(month: MonthKey): void {
    this.saveReflection({ id: month, status: 'skipped', updatedAt: isoDay(new Date()) });
  }

  /** Deletes a pocket money spend. Returns false for an unknown id. */
  removePocketSpend(id: string): boolean {
    if (!this.pocketSpends().some((s) => s.id === id)) return false;
    this.update((d) => ({ ...d, pocketSpends: (d.pocketSpends ?? []).filter((s) => s.id !== id) }));
    return true;
  }

  private hasGoal(id: string): boolean {
    return this.goals().some((g) => g.id === id);
  }

  /** Appends a rule at the lowest priority and returns its id; `null` for blank text or an unknown category. */
  addRule(fields: RuleFields): string | null {
    const rule = this.validRule(fields);
    if (!rule) return null;
    const id = crypto.randomUUID();
    this.update((d) => ({ ...d, categoryRules: [...(d.categoryRules ?? []), { id, ...rule }] }));
    return id;
  }

  /** Replaces the fields of a rule, keeping its position. False, changing nothing, when invalid or unknown. */
  updateRule(id: string, fields: RuleFields): boolean {
    const rule = this.validRule(fields);
    if (!rule || !this.categoryRules().some((r) => r.id === id)) return false;
    this.update((d) => ({
      ...d,
      categoryRules: (d.categoryRules ?? []).map((r) => (r.id === id ? { id, ...rule } : r)),
    }));
    return true;
  }

  /**
   * Carries out an accepted offer: changes the category and text of its rule, or appends a payee rule.
   * Returns the id of that rule, or `null`, changing nothing, when the offer is no longer valid.
   */
  applyRuleOffer(offer: RuleOffer): string | null {
    const existing = this.categoryRules().find((r) => r.id === offer.ruleId);
    if (existing) {
      return this.updateRule(existing.id, {
        ...existing,
        text: offer.text,
        categoryId: offer.categoryId,
      })
        ? existing.id
        : null;
    }
    return this.addRule({ field: 'any', text: offer.text, categoryId: offer.categoryId });
  }

  /**
   * For each entry that a rule decides (the first rule matching it) and whose category is not that
   * rule's yet: the entry's id, grouped by rule id. Computed in one pass and cached.
   */
  private readonly pendingByRule = computed(() =>
    pendingByRule(this.state(), this.state().categoryRules ?? []),
  );

  /**
   * Ids of the stored expenses and income that this rule decides, because it is the first rule
   * that matches them, and whose category is not the rule's yet.
   */
  ruleMatches(ruleId: string): string[] {
    return this.pendingByRule().get(ruleId) ?? [];
  }

  /**
   * The stored expenses and income that a rule with this text and category would change if it were
   * saved now: `ruleId` replaces the rule of that id in place, `null` appends a new rule. Uses the
   * same matching and rule order as `ruleMatches`, so the preview equals what applying would do.
   */
  previewRule(draft: {
    ruleId: string | null;
    text: string;
    categoryId: string;
  }): RulePreviewEntry[] {
    const data = this.state();
    const rules = data.categoryRules ?? [];
    const id = draft.ruleId ?? PREVIEW_RULE_ID;
    const candidate: CategoryRule = {
      id,
      field: 'any',
      text: draft.text,
      categoryId: draft.categoryId,
    };
    const withDraft =
      draft.ruleId !== null && rules.some((r) => r.id === draft.ruleId)
        ? rules.map((r) => (r.id === draft.ruleId ? candidate : r))
        : [...rules, candidate];
    const ids = new Set(pendingByRule(data, withDraft).get(id) ?? []);
    const entries: RulePreviewEntry[] = [];
    for (const t of data.transactions) {
      if (ids.has(t.id)) {
        entries.push({
          id: t.id,
          payee: t.note,
          purpose: t.purpose,
          amountCents: t.amountCents,
          date: t.date,
        });
      }
    }
    for (const x of data.deposits ?? []) {
      if (ids.has(x.id)) {
        entries.push({
          id: x.id,
          payee: x.payee,
          purpose: x.purpose,
          amountCents: x.amountCents,
          date: x.date,
        });
      }
    }
    return entries;
  }

  /** Moves everything `ruleMatches` lists to the rule's category. Returns how many changed. */
  applyRuleToExisting(ruleId: string): number {
    return this.applyRuleReversibly(ruleId)?.count ?? 0;
  }

  /** Like `applyRuleToExisting`, but returns how to take the change back; `null` when nothing changed. */
  applyRuleReversibly(ruleId: string): Reversible | null {
    const rule = this.categoryRules().find((r) => r.id === ruleId);
    return rule ? this.recategorizeReversibly(this.ruleMatches(ruleId), rule.categoryId) : null;
  }

  removeRule(id: string): void {
    this.update((d) => ({
      ...d,
      categoryRules: (d.categoryRules ?? []).filter((r) => r.id !== id),
    }));
  }

  /** Moves a rule up (`-1`) or down (`1`) in the priority order; stops at the ends. */
  moveRule(id: string, delta: -1 | 1): void {
    const rules = [...this.categoryRules()];
    const from = rules.findIndex((r) => r.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= rules.length) return;
    [rules[from], rules[to]] = [rules[to], rules[from]];
    this.update((d) => ({ ...d, categoryRules: rules }));
  }

  private validRule(fields: RuleFields): RuleFields | null {
    const text = fields.text.trim();
    if (!text || !this.state().categories.some((c) => c.id === fields.categoryId)) return null;
    return { field: fields.field, text, categoryId: fields.categoryId };
  }

  /**
   * Adds all rows as imported expenses in one update. Rows with a non-positive amount or an
   * unknown category are skipped. Returns the number of transactions added.
   */
  importTransactions(rows: readonly ImportRow[]): number {
    const known = new Set(this.state().categories.map((c) => c.id));
    const valid = rows.filter(
      (r) => Number.isSafeInteger(r.amountCents) && r.amountCents > 0 && known.has(r.categoryId),
    );
    if (valid.length === 0) return 0;
    const added: Transaction[] = valid.map((r) => ({
      id: crypto.randomUUID(),
      amountCents: r.amountCents,
      categoryId: r.categoryId,
      date: r.date,
      note: r.payee.trim(),
      source: 'import',
    }));
    this.update((d) => ({ ...d, transactions: [...d.transactions, ...added] }));
    return added.length;
  }

  setComdirectBackground(enabled: boolean): void {
    this.update((d) => ({ ...d, settings: { ...d.settings, comdirectBackground: enabled } }));
  }

  /** Sets how many days of bank history the sync asks for; `false` for an unsupported window. */
  setComdirectWindowDays(days: number): boolean {
    if (!COMDIRECT_WINDOWS.includes(days)) return false;
    this.update((d) => ({ ...d, settings: { ...d.settings, comdirectWindowDays: days } }));
    return true;
  }

  /**
   * Books synced bank rows in one update: negative amounts become imported expenses, positive
   * ones deposits (categorised by a rule when one matches). Rows whose `reference` is already stored or was deleted by the user are skipped, so overlapping syncs are
   * safe. A purchase takes its category from the first matching rule, else from a matching keyword, else from a category named `Other` (or `Sonstiges`, its German recommended name);
   * with neither it is left out and counted in `needCategory`, and the next sync offers it again.
   */
  importBankTransactions(rows: readonly BankRow[]): BankImportResult {
    const data = this.state();
    const seen = new Set([
      ...data.transactions.map((t) => t.externalId),
      ...(data.deposits ?? []).map((d) => d.externalId),
      ...(data.dismissedBankRefs ?? []),
    ]);
    const other = data.categories.find((c) =>
      FALLBACK_CATEGORY_NAMES.includes(c.name.trim().toLowerCase()),
    )?.id;
    const known = new Set(data.categories.map((c) => c.id));
    const byKeyword = keywordMatcher(this.categoryKeywords(), data.categories);
    const rules = data.categoryRules ?? [];
    const purchases: Transaction[] = [];
    const deposits: Deposit[] = [];
    const conflicts: BankConflict[] = [];
    const claimed = new Set<string>();
    let needCategory = 0;
    for (const row of rows) {
      const valid =
        row.reference &&
        !seen.has(row.reference) &&
        Number.isSafeInteger(row.amountCents) &&
        row.amountCents !== 0 &&
        /^\d{4}-\d{2}-\d{2}$/.test(row.bookingDate);
      if (!valid) continue;
      seen.add(row.reference);
      const payee = row.payee.trim();
      const purpose = row.purpose?.trim() ?? '';
      if (row.amountCents > 0) {
        const income = this.findOwnEntry(data.deposits ?? [], row.amountCents, row, claimed);
        if (income) {
          claimed.add(income.id);
          conflicts.push({ row, kind: 'income', entryId: income.id });
          continue;
        }
        const incomeRule = applyRules(rules, { payee, purpose }, known);
        deposits.push({
          id: crypto.randomUUID(),
          amountCents: row.amountCents,
          date: row.bookingDate,
          payee,
          ...(purpose && { purpose }),
          externalId: row.reference,
          ...(incomeRule ? { categoryId: incomeRule } : {}),
        });
        continue;
      }
      const entry = this.findOwnEntry(data.transactions, -row.amountCents, row, claimed);
      if (entry) {
        claimed.add(entry.id);
        conflicts.push({ row, kind: 'purchase', entryId: entry.id });
        continue;
      }
      const categoryId =
        applyRules(rules, { payee, purpose }, known) ?? byKeyword(payee, purpose) ?? other;
      if (!categoryId) {
        needCategory++;
        seen.delete(row.reference);
        continue;
      }
      purchases.push({
        id: crypto.randomUUID(),
        amountCents: -row.amountCents,
        categoryId,
        date: row.bookingDate,
        note: payee,
        ...(purpose && { purpose }),
        source: 'import',
        externalId: row.reference,
      });
    }
    const backfill = new Map(
      rows
        .filter((r) => r.reference && r.purpose?.trim())
        .map((r) => [r.reference, r.purpose!.trim()]),
    );
    const lacksPurpose = (e: { externalId?: string; purpose?: string }) =>
      !e.purpose && e.externalId !== undefined && backfill.has(e.externalId);
    const backfills =
      data.transactions.some(lacksPurpose) || (data.deposits ?? []).some(lacksPurpose);
    if (backfills) {
      this.update((d) => ({
        ...d,
        transactions: d.transactions.map((t) =>
          lacksPurpose(t) ? { ...t, purpose: backfill.get(t.externalId!)! } : t,
        ),
        deposits: (d.deposits ?? []).map((x) =>
          lacksPurpose(x) ? { ...x, purpose: backfill.get(x.externalId!)! } : x,
        ),
      }));
    }
    if (purchases.length > 0 || deposits.length > 0) {
      this.update((d) => ({
        ...d,
        transactions: [...d.transactions, ...purchases],
        deposits: [...(d.deposits ?? []), ...deposits],
      }));
    }
    return { purchases: purchases.length, deposits: deposits.length, needCategory, conflicts };
  }

  /** The unclaimed entry without bank reference with `amountCents` and the nearest date, if close enough. */
  private findOwnEntry<
    T extends { id: string; date: string; amountCents: number; externalId?: string },
  >(
    entries: readonly T[],
    amountCents: number,
    row: BankRow,
    claimed: ReadonlySet<string>,
  ): T | undefined {
    const rowDay = dayNumber(row.bookingDate);
    let best: T | undefined;
    let bestGap = DUPLICATE_DAY_TOLERANCE + 1;
    for (const t of entries) {
      if (t.externalId || claimed.has(t.id) || t.amountCents !== amountCents) continue;
      const gap = Math.abs(dayNumber(t.date) - rowDay);
      if (gap < bestGap) {
        best = t;
        bestGap = gap;
      }
    }
    return best;
  }

  /**
   * Settles a held-back bank row against the user's entry `conflict.entryId`. `keep-entry` marks
   * the entry as synced with the bank reference; `use-bank` also takes the bank's date, amount and
   * payee but keeps the user's category and receipt; `keep-both` books the bank row as new.
   * Returns `false` when the entry is gone or already synced, or the reference is already known.
   */
  resolveBankConflict(conflict: BankConflict, choice: BankConflictChoice): boolean {
    const { row, entryId, kind } = conflict;
    const data = this.state();
    const known = new Set([
      ...data.transactions.map((t) => t.externalId),
      ...(data.deposits ?? []).map((x) => x.externalId),
      ...(data.dismissedBankRefs ?? []),
    ]);
    if (known.has(row.reference)) return false;
    const payee = row.payee.trim();
    const purpose = row.purpose?.trim() ?? '';
    if (kind === 'income') {
      const entry = (data.deposits ?? []).find((x) => x.id === entryId);
      if (!entry || entry.externalId || row.amountCents <= 0) return false;
      const patch: Deposit =
        choice === 'keep-entry'
          ? { ...entry, externalId: row.reference }
          : {
              ...entry,
              amountCents: row.amountCents,
              date: row.bookingDate,
              payee,
              ...(purpose && { purpose }),
              externalId: row.reference,
            };
      this.update((d) => ({
        ...d,
        deposits:
          choice === 'keep-both'
            ? [...(d.deposits ?? []), { ...patch, id: crypto.randomUUID() }]
            : (d.deposits ?? []).map((x) => (x.id === entryId ? patch : x)),
      }));
      return true;
    }
    const entry = data.transactions.find((t) => t.id === entryId);
    if (!entry || entry.externalId || row.amountCents >= 0) return false;
    if (choice === 'keep-entry') {
      this.update((d) => ({
        ...d,
        transactions: d.transactions.map((t) =>
          t.id === entryId ? { ...t, externalId: row.reference } : t,
        ),
      }));
    } else if (choice === 'use-bank') {
      this.update((d) => ({
        ...d,
        transactions: d.transactions.map((t) =>
          t.id === entryId
            ? {
                ...withoutSplits(t),
                amountCents: -row.amountCents,
                date: row.bookingDate,
                note: payee,
                ...(purpose && { purpose }),
                source: t.source === 'manual' ? 'import' : t.source,
                externalId: row.reference,
              }
            : t,
        ),
      }));
    } else {
      this.update((d) => ({
        ...d,
        transactions: [
          ...d.transactions,
          {
            id: crypto.randomUUID(),
            amountCents: -row.amountCents,
            categoryId: entry.categoryId,
            date: row.bookingDate,
            note: payee,
            ...(purpose && { purpose }),
            source: 'import',
            externalId: row.reference,
          },
        ],
      }));
    }
    return true;
  }

  /** Valid fields with trimmed name and derived day and month, or `null` when anything is invalid. */
  private recurringFrom(fields: RecurringFields): Omit<RecurringItem, 'id' | 'paused'> | null {
    const name = fields.name.trim();
    const { amountCents, categoryId, interval, everyMonths, nextDue } = fields;
    if (!name || !Number.isSafeInteger(amountCents) || amountCents <= 0) return null;
    if (!this.state().categories.some((c) => c.id === categoryId)) return null;
    if (!isValidDueDate(nextDue)) return null;
    if (interval === 'months') {
      if (!everyMonths || !Number.isInteger(everyMonths)) return null;
      if (everyMonths < 2 || everyMonths > MAX_EVERY_MONTHS) return null;
    }
    const { month, day } = parseIsoDate(nextDue);
    return {
      name,
      amountCents,
      categoryId,
      interval,
      ...(interval === 'months' ? { everyMonths } : {}),
      dayOfMonth: day,
      ...(interval === 'yearly' ? { month } : {}),
      nextDue,
    };
  }

  /** Appends an active recurring item and returns its id; `null` when a field is invalid. */
  addRecurring(fields: RecurringFields): string | null {
    const item = this.recurringFrom(fields);
    if (!item) return null;
    const id = crypto.randomUUID();
    this.update((d) => ({ ...d, recurring: [...d.recurring, { ...item, id, paused: false }] }));
    return id;
  }

  /**
   * Replaces the item's fields; id and paused state stay. When `nextDue` is unchanged the booking
   * day stays too, so a 31st item shown as 28 Feb keeps booking on the 31st. Returns false when
   * invalid or unknown.
   */
  updateRecurring(id: string, fields: RecurringFields): boolean {
    const item = this.recurringFrom(fields);
    const old = this.state().recurring.find((r) => r.id === id);
    if (!item || !old) return false;
    const dayOfMonth = item.nextDue === old.nextDue ? old.dayOfMonth : item.dayOfMonth;
    this.update((d) => ({
      ...d,
      recurring: d.recurring.map((r) =>
        r.id === id ? { ...item, dayOfMonth, id, paused: r.paused } : r,
      ),
    }));
    return true;
  }

  /**
   * Pauses or resumes an item. Resuming moves `nextDue` to the first date on or after `today`,
   * so the paused period is not booked afterwards.
   */
  setRecurringPaused(id: string, paused: boolean, today: IsoDate): boolean {
    if (!this.state().recurring.some((r) => r.id === id)) return false;
    this.update((d) => ({
      ...d,
      recurring: d.recurring.map((r) =>
        r.id !== id ? r : { ...r, paused, nextDue: paused ? r.nextDue : firstDueFrom(r, today) },
      ),
    }));
    return true;
  }

  /** Adds the proposal as an active recurring item and returns its id; `null` when it is invalid. */
  acceptRecurringProposal(proposal: RecurringProposal): string | null {
    const id = this.addRecurring({
      name: proposal.name,
      amountCents: proposal.amountCents,
      categoryId: proposal.categoryId,
      interval: proposal.interval,
      nextDue: proposal.nextDue,
    });
    // `nextDue` may be a clamped 28 Feb for a payee that books on the 31st; keep the usual day.
    if (id) {
      this.update((d) => ({
        ...d,
        recurring: d.recurring.map((r) =>
          r.id === id ? { ...r, dayOfMonth: proposal.dayOfMonth } : r,
        ),
      }));
    }
    return id;
  }

  /** Stops proposing the payee. Safe to call twice. */
  dismissRecurringProposal(key: string): void {
    if (this.state().dismissedRecurring?.includes(key)) return;
    this.update((d) => ({ ...d, dismissedRecurring: [...(d.dismissedRecurring ?? []), key] }));
  }

  /** Stores the expected spend curve of a month. Does nothing when it is already stored, so it is safe to call on every change. */
  saveForecast(month: MonthKey, curve: Cents[]): void {
    const stored = this.state().forecasts?.[month];
    if (stored && stored.length === curve.length && stored.every((c, i) => c === curve[i])) return;
    this.update((d) => ({ ...d, forecasts: { ...d.forecasts, [month]: curve } }));
  }

  deleteRecurring(id: string): boolean {
    if (!this.state().recurring.some((r) => r.id === id)) return false;
    this.update((d) => ({ ...d, recurring: d.recurring.filter((r) => r.id !== id) }));
    return true;
  }

  /**
   * Books every due date up to and including `today` of each active item as a transaction and
   * advances `nextDue` past `today`, in one update. Returns the number of bookings. Safe to call
   * repeatedly: a booked date is never due again, and a transaction id built from item and date
   * guards against a second booking. Does nothing when loading failed.
   */
  bookDueRecurring(today: IsoDate): number {
    if (!this.loaded) return 0;
    const existing = new Set(this.state().transactions.map((t) => t.id));
    const booked: Transaction[] = [];
    const recurring = this.state().recurring.map((item) => {
      const dates = dueDates(item, today);
      if (dates.length === 0) return item;
      for (const date of dates) {
        const id = `recurring:${item.id}:${date}`;
        if (existing.has(id)) continue;
        booked.push({
          id,
          amountCents: item.amountCents,
          categoryId: item.categoryId,
          date,
          note: item.name,
          source: 'recurring',
        });
      }
      return { ...item, nextDue: nextOccurrence(item, dates[dates.length - 1]) };
    });
    if (recurring.every((r, i) => r === this.state().recurring[i])) return 0;
    this.update((d) => ({ ...d, transactions: [...d.transactions, ...booked], recurring }));
    return booked.length;
  }
}

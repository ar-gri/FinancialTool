import { computed, effect, inject, Injectable, signal } from '@angular/core';
import {
  Category,
  CategoryRule,
  Cents,
  GameState,
  IsoDate,
  MonthKey,
  RecurringItem,
  SavingsTransfer,
  STORE_VERSION,
  StoreData,
  Transaction,
} from './model';
import { toggleEquipped } from '../game/items';
import { levelForXp, XP_PER_EXPENSE } from '../game/xp';
import { addMonths, monthKeyOf } from './month';
import {
  dueDates,
  firstDueFrom,
  isValidDueDate,
  MAX_EVERY_MONTHS,
  nextOccurrence,
  parseIsoDate,
} from './recurrence';
import { defaultCategories, SEED_ENABLED, seedData } from './seed';
import { STORAGE } from './storage';

export type CategoryFields = Pick<Category, 'name' | 'icon' | 'color'>;

export type RuleFields = Pick<CategoryRule, 'field' | 'text' | 'categoryId'>;

export type ExpenseFields = Pick<
  Transaction,
  'amountCents' | 'categoryId' | 'date' | 'note' | 'receipt'
>;

/** A row accepted in the import preview. */
export interface ImportRow {
  amountCents: Cents;
  categoryId: string;
  date: string;
  /** The payee as shown in the statement; stored as the transaction note. */
  payee: string;
}

/** Lower-cases and collapses whitespace so that payees compare equal across statements. */
export function normalizePayee(payee: string): string {
  return payee.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Turns the legacy exact-payee `importRules` into payee rules after the existing ones. The legacy
 * field is removed; data without it is returned unchanged.
 */
export function withMigratedRules(data: StoreData): StoreData {
  if (!data.importRules) return data;
  const { importRules, ...rest } = data;
  // Legacy rules matched the whole payee; as contains-rules the longer, more specific text goes first.
  const migrated: CategoryRule[] = Object.entries(importRules)
    .sort(([a], [b]) => b.length - a.length)
    .map(([text, categoryId]) => ({
      id: crypto.randomUUID(),
      field: 'payee',
      text,
      categoryId,
    }));
  return { ...rest, categoryRules: [...(data.categoryRules ?? []), ...migrated] };
}

export type RecurringFields = Pick<
  RecurringItem,
  'name' | 'amountCents' | 'categoryId' | 'interval' | 'everyMonths' | 'nextDue'
>;

export function emptyGameState(): GameState {
  return {
    xp: 0,
    level: 1,
    streakDays: 0,
    completedQuests: [],
    badges: [],
    ownedItems: [],
    equipped: { head: null, face: null, neck: null },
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

@Injectable({ providedIn: 'root' })
export class Store {
  private readonly storage = inject(STORAGE);
  private readonly seedEnabled = inject(SEED_ENABLED);
  private readonly state = signal<StoreData>(emptyData());
  /** The data object last loaded from or written to storage; used to skip redundant saves. */
  private persisted: StoreData | null = null;
  private loaded = false;

  readonly data = this.state.asReadonly();
  readonly categories = computed(() => this.state().categories);
  readonly transactions = computed(() => this.state().transactions);
  readonly recurring = computed(() => this.state().recurring);
  readonly game = computed(() => this.state().game);
  readonly settings = computed(() => this.state().settings);
  readonly savingsTransfers = computed(() => this.state().savingsTransfers ?? []);
  readonly categoryRules = computed(() => this.state().categoryRules ?? []);

  private readonly month = signal<MonthKey>(monthKeyOf(new Date()));
  /** The month all month-based views show. Not persisted: every start begins at the current month. */
  readonly selectedMonth = this.month.asReadonly();

  constructor() {
    // Effects run once per change-detection flush, so several updates in a row cause one save.
    effect(() => {
      const data = this.state();
      if (!this.loaded || data === this.persisted) return;
      this.persisted = data;
      this.storage.save(data).catch((err) => console.error('Saving failed', err));
    });
  }

  /**
   * Loads the stored data. Call once at startup, before the first view renders.
   * When nothing is stored, the store starts with the sample data if seeding is enabled
   * and otherwise with the default categories.
   */
  async init(): Promise<void> {
    let stored: StoreData | null;
    try {
      stored = await this.storage.load();
    } catch (err) {
      // Start empty so the app still opens, but never save: that would overwrite the unreadable file.
      console.error('Loading failed, changes will not be saved', err);
      return;
    }
    const loaded =
      stored ??
      (this.seedEnabled ? seedData() : { ...emptyData(), categories: defaultCategories() });
    // Files saved before quests and badges existed lack those fields.
    const data: StoreData = stored
      ? withMigratedRules({ ...loaded, game: { ...emptyGameState(), ...loaded.game } })
      : loaded;
    // A fresh store stays unpersisted so the effect writes it to disk.
    this.persisted = stored ? data : null;
    this.state.set(data);
    this.loaded = true;
  }

  /** Moves the selected month by `delta` months; years roll over (2026-12 + 1 = 2027-01). */
  stepMonth(delta: number): void {
    this.month.update((key) => addMonths(key, delta));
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

  /** Appends a category and returns its id; `null` (nothing added) when the name is blank. */
  addCategory(fields: CategoryFields): string | null {
    const name = fields.name.trim();
    if (!name) return null;
    const id = crypto.randomUUID();
    const category: Category = { ...fields, name, id, monthlyLimitCents: null };
    this.update((d) => ({ ...d, categories: [...d.categories, category] }));
    return id;
  }

  /** Changes name, icon and color; id and monthly limit stay. Returns false when nothing changed. */
  updateCategory(id: string, fields: CategoryFields): boolean {
    const name = fields.name.trim();
    if (!name || !this.state().categories.some((c) => c.id === id)) return false;
    this.update((d) => ({
      ...d,
      categories: d.categories.map((c) => (c.id === id ? { ...c, ...fields, name } : c)),
    }));
    return true;
  }

  /**
   * Sets or, with `null`, removes a category's monthly limit. Returns false, changing nothing,
   * when the id is unknown or the limit is not a positive whole number of cents.
   */
  setCategoryLimit(id: string, limitCents: Cents | null): boolean {
    if (limitCents !== null && !(Number.isInteger(limitCents) && limitCents > 0)) return false;
    if (!this.state().categories.some((c) => c.id === id)) return false;
    this.update((d) => ({
      ...d,
      categories: d.categories.map((c) =>
        c.id === id ? { ...c, monthlyLimitCents: limitCents } : c,
      ),
    }));
    return true;
  }

  /**
   * Deletes a category. Its transactions and recurring items move to `moveToId`, which is
   * required when any exist. Returns false, changing nothing, when the id is unknown, it is the
   * last category, or `moveToId` is missing, unknown or the deleted category itself.
   */
  deleteCategory(id: string, moveToId?: string): boolean {
    const d = this.state();
    if (d.categories.length < 2 || !d.categories.some((c) => c.id === id)) return false;
    const used =
      d.transactions.some((t) => t.categoryId === id) ||
      d.recurring.some((r) => r.categoryId === id);
    if (used && (!moveToId || moveToId === id || !d.categories.some((c) => c.id === moveToId))) {
      return false;
    }
    const move = <T extends { categoryId: string }>(item: T): T =>
      moveToId && item.categoryId === id ? { ...item, categoryId: moveToId } : item;
    this.update((data) => ({
      ...data,
      categories: data.categories.filter((c) => c.id !== id),
      transactions: data.transactions.map(move),
      recurring: data.recurring.map(move),
      categoryRules: (data.categoryRules ?? []).filter((r) => r.categoryId !== id),
    }));
    return true;
  }

  /**
   * Appends a manual expense and returns its id. Returns `null`, adding nothing, when the amount
   * is not a positive whole number of cents or the category does not exist.
   */
  addTransaction(fields: ExpenseFields): string | null {
    const { amountCents, categoryId } = fields;
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return null;
    if (!this.state().categories.some((c) => c.id === categoryId)) return null;
    const id = crypto.randomUUID();
    const transaction: Transaction = { ...fields, note: fields.note.trim(), id, source: 'manual' };
    this.update((d) => {
      const xp = d.game.xp + XP_PER_EXPENSE;
      return {
        ...d,
        transactions: [...d.transactions, transaction],
        game: { ...d.game, xp, level: levelForXp(xp) },
      };
    });
    return id;
  }

  /**
   * Records money moved to savings on `date` and returns its id. Returns `null`, adding nothing,
   * when the amount is not a positive whole number of cents.
   */
  addSavingsTransfer(amountCents: Cents, date: IsoDate): string | null {
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return null;
    const id = crypto.randomUUID();
    const transfer: SavingsTransfer = { id, amountCents, date };
    this.update((d) => ({ ...d, savingsTransfers: [...(d.savingsTransfers ?? []), transfer] }));
    return id;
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

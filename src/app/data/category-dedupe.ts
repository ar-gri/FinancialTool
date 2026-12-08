import { de } from '../i18n/de';
import { en } from '../i18n/en';
import { moveTransactionCategories } from './split';
import { Category, StoreData } from './model';
import { defaultCategories } from './seed';

/** Lower-case English or German name of a recommended category to its seed id. */
const SEED_NAMES: ReadonlyMap<string, string> = new Map(
  defaultCategories().flatMap(({ id }) => {
    const key = `category.default.${id}` as keyof typeof en;
    return [
      [en[key].toLowerCase(), id],
      [de[key].toLowerCase(), id],
    ] as const;
  }),
);

/** The seed id a category is named after in English or German, or `null` for a custom name. */
export function seedIdOf(category: Pick<Category, 'name'>): string | null {
  return SEED_NAMES.get(category.name.trim().toLowerCase()) ?? null;
}

/**
 * Collapses recommended categories that exist twice because two devices ran the welcome guide in
 * different languages (`Other` and `Sonstiges`, each with its own id). The category with the
 * lowest id survives, so every device picks the same one; it takes the German name, the first
 * limit found, and everything the others held (bookings, rules, keywords). Matching is by name
 * only, so a custom category named like a recommended one in the other language collapses too,
 * and an English-only user sees the survivor renamed to German (the app prefers German). Returns
 * the same object when there is nothing to collapse.
 */
export function mergeDuplicateCategories(data: StoreData): StoreData {
  const groups = new Map<string, Category[]>();
  for (const c of data.categories) {
    const seedId = seedIdOf(c);
    if (seedId) groups.set(seedId, [...(groups.get(seedId) ?? []), c]);
  }
  const duplicated = [...groups.entries()].filter(([, members]) => members.length > 1);
  if (duplicated.length === 0) return data;

  const survivorOf = new Map<string, string>();
  const survivors = new Map<string, Category>();
  for (const [seedId, members] of duplicated) {
    const sorted = [...members].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const limited = sorted.find((c) => c.monthlyLimitCents !== null);
    const [first] = sorted;
    survivors.set(first.id, {
      ...(limited ?? first),
      id: first.id,
      name: de[`category.default.${seedId}` as keyof typeof de],
    });
    for (const c of sorted.slice(1)) survivorOf.set(c.id, first.id);
  }

  const redirect = <T extends { categoryId?: string }>(item: T): T => {
    const to = item.categoryId ? survivorOf.get(item.categoryId) : undefined;
    return to ? { ...item, categoryId: to } : item;
  };
  const next: StoreData = {
    ...data,
    categories: data.categories
      .filter((c) => !survivorOf.has(c.id))
      .map((c) => survivors.get(c.id) ?? c),
    transactions: data.transactions.map((t) => moveTransactionCategories(t, survivorOf)),
    recurring: data.recurring.map(redirect),
  };
  if (data.deposits) next.deposits = data.deposits.map(redirect);
  if (data.categoryRules) next.categoryRules = data.categoryRules.map(redirect);
  if (data.categoryKeywords) {
    const keywords: Record<string, string[]> = {};
    for (const [id, words] of Object.entries(data.categoryKeywords)) {
      const to = survivorOf.get(id) ?? id;
      keywords[to] = [...new Set([...(keywords[to] ?? []), ...words])];
    }
    next.categoryKeywords = keywords;
  }
  return next;
}

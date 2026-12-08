import { seedIdOf } from './category-dedupe';
import { Category, StoreData, TransactionSplit } from './model';
import { isValidSplit } from './split';

type Booked = {
  id: string;
  amountCents: number;
  externalId?: string;
  categoryId?: string;
  purpose?: string;
  splits?: TransactionSplit[];
};

/**
 * Collapses entries that share a bank reference. Two devices that sync the same bank booking
 * each create it under a random id, and the Google sync merges by id, so both copies survive.
 * The copy with the lowest id stays, so every device picks the same one. It keeps the category
 * of the first copy (by id) whose category is not the fallback `Other`, falling back to its own,
 * and takes a purpose or receipt another copy has when it lacks one (the survivor's own wins). A category that no longer exists counts like `Other`. A valid split on any copy is kept with the survivor and decides its category. Edits to the note or amount of a dropped copy are lost. Returns the same object
 * when there is nothing to collapse.
 */
export function mergeDuplicateTransactions(data: StoreData): StoreData {
  const transactions = collapse(data.transactions, data.categories, ['purpose', 'receipt']);
  const deposits = data.deposits && collapse(data.deposits, data.categories, ['purpose']);
  if (transactions === data.transactions && deposits === data.deposits) return data;
  return { ...data, transactions, ...(deposits && { deposits }) };
}

function collapse<T extends Booked>(
  entries: T[],
  categories: readonly Category[],
  inherited: readonly (keyof T)[],
): T[] {
  const groups = new Map<string, T[]>();
  for (const e of entries) {
    if (e.externalId) groups.set(e.externalId, [...(groups.get(e.externalId) ?? []), e]);
  }
  const duplicated = [...groups.values()].filter((g) => g.length > 1);
  if (duplicated.length === 0) return entries;

  const isFallback = (id: string | undefined) => {
    const category = categories.find((c) => c.id === id);
    return !category || seedIdOf(category) === 'other';
  };
  const survivors = new Map<string, T>();
  const dropped = new Set<string>();
  for (const group of duplicated) {
    const [first, ...rest] = [...group].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const merged: T = { ...first };
    // A split the user made on any copy wins over the category rule: it is the user's own choice.
    const split = [first, ...rest].find(
      (e) => e.splits && isValidSplit(first.amountCents, e.splits),
    );
    const chosen = [first, ...rest].find((e) => e.categoryId && !isFallback(e.categoryId));
    if (split?.splits) {
      merged.splits = split.splits;
      merged.categoryId = split.categoryId;
    } else if (chosen?.categoryId) {
      merged.categoryId = chosen.categoryId;
    }
    for (const key of inherited) {
      if (merged[key] === undefined) {
        const donor = rest.find((e) => e[key] !== undefined);
        if (donor) merged[key] = donor[key];
      }
    }
    survivors.set(first.id, merged);
    for (const e of rest) dropped.add(e.id);
  }
  return entries.filter((e) => !dropped.has(e.id)).map((e) => survivors.get(e.id) ?? e);
}

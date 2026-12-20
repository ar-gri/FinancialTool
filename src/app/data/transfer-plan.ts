import { moveTransactionCategories } from './split';
import { rulesFromLegacy } from '../import/rules';
import { defaultKeywords } from './keywords';
import { StoreData } from './model';

export type ImportMode = 'merge' | 'replace';

/** The record lists shown in the preview, in display order. */
export const PREVIEW_KINDS = [
  'categories',
  'transactions',
  'deposits',
  'recurring',
  'goals',
  'savingsTransfers',
  'pocketMoney',
  'pocketSpends',
] as const;
export type PreviewKind = (typeof PREVIEW_KINDS)[number];

export interface PreviewRow {
  kind: PreviewKind;
  /** Records the import adds. */
  added: number;
  /** Records the import deletes; only `replace` does. */
  removed: number;
  /** Records in the file that are left out because the device already has them; only `merge`. */
  skipped: number;
}

export interface ImportPlan {
  mode: ImportMode;
  /** The data as it will be after the import. Receipt values of imported transactions are still the file's keys. */
  data: StoreData;
  /** Ids of the transactions taken from the file, whose receipts must be stored and renamed. */
  importedTransactionIds: string[];
  rows: PreviewRow[];
}

type Keyed = { id: string; externalId?: string };

/**
 * Works out what an import does, without changing anything. `merge` adds what the device lacks and
 * keeps its own copy of everything it already has (same id, same bank reference, or a category
 * with the same name), also its game progress and settings. `replace` takes the file's data whole.
 */
export function planImport(current: StoreData, raw: StoreData, mode: ImportMode): ImportPlan {
  const incoming = withValidForecasts(raw);
  return mode === 'replace' ? planReplace(current, incoming) : planMerge(current, incoming);
}

/** Drops forecast months whose curve is not a list of finite numbers; a file can hold anything. */
function withValidForecasts(data: StoreData): StoreData {
  if (!data.forecasts) return data;
  const valid = Object.entries(data.forecasts).filter(
    ([, curve]) => Array.isArray(curve) && curve.every((c) => Number.isFinite(c)),
  );
  return { ...data, forecasts: Object.fromEntries(valid) };
}

const list = <K extends PreviewKind>(data: StoreData, kind: K): Keyed[] =>
  (data[kind] ?? []) as unknown as Keyed[];

function planReplace(current: StoreData, incoming: StoreData): ImportPlan {
  return {
    mode: 'replace',
    data: incoming,
    importedTransactionIds: incoming.transactions.map((t) => t.id),
    rows: PREVIEW_KINDS.map((kind) => ({
      kind,
      added: list(incoming, kind).length,
      removed: list(current, kind).length,
      skipped: 0,
    })),
  };
}

/** Takes the incoming records the device does not have yet, counting the rest as skipped. */
function mergeList<T extends Keyed>(
  have: readonly T[],
  incoming: readonly T[],
  adapt: (item: T) => T = (item) => item,
): { merged: T[]; added: T[]; skipped: number } {
  const ids = new Set(have.map((x) => x.id));
  const refs = new Set(have.flatMap((x) => (x.externalId ? [x.externalId] : [])));
  const added: T[] = [];
  for (const item of incoming) {
    if (ids.has(item.id) || (item.externalId && refs.has(item.externalId))) continue;
    ids.add(item.id);
    if (item.externalId) refs.add(item.externalId);
    added.push(adapt(item));
  }
  return { merged: [...have, ...added], added, skipped: incoming.length - added.length };
}

function planMerge(current: StoreData, incoming: StoreData): ImportPlan {
  // Maps a category id of the file to the device's category with that id or name.
  const categoryMap = new Map<string, string>();
  const byName = new Map(current.categories.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const knownIds = new Set(current.categories.map((c) => c.id));
  const newCategories = [];
  let categorySkipped = 0;
  for (const c of incoming.categories) {
    const existing = knownIds.has(c.id) ? c.id : byName.get(c.name.trim().toLowerCase());
    if (existing) {
      categoryMap.set(c.id, existing);
      categorySkipped++;
      continue;
    }
    categoryMap.set(c.id, c.id);
    knownIds.add(c.id);
    byName.set(c.name.trim().toLowerCase(), c.id);
    newCategories.push(c);
  }
  const mapId = (id: string) => categoryMap.get(id) ?? id;

  const moves = new Map([...categoryMap].filter(([from, to]) => from !== to));
  const transactions = mergeList(current.transactions, incoming.transactions, (t) =>
    moveTransactionCategories(t, moves),
  );
  const deposits = mergeList(current.deposits ?? [], incoming.deposits ?? [], (d) =>
    d.categoryId ? { ...d, categoryId: mapId(d.categoryId) } : d,
  );
  const recurring = mergeList(current.recurring, incoming.recurring, (r) => ({
    ...r,
    categoryId: mapId(r.categoryId),
  }));
  const goals = mergeList(current.goals ?? [], incoming.goals ?? []);
  const savingsTransfers = mergeList(
    current.savingsTransfers ?? [],
    incoming.savingsTransfers ?? [],
  );
  const pocketMoney = mergeList(current.pocketMoney ?? [], incoming.pocketMoney ?? []);
  const pocketSpends = mergeList(current.pocketSpends ?? [], incoming.pocketSpends ?? []);

  const data: StoreData = {
    ...current,
    categories: [...current.categories, ...newCategories],
    transactions: transactions.merged,
    recurring: recurring.merged,
  };
  if (deposits.added.length) data.deposits = deposits.merged;
  if (goals.added.length) data.goals = goals.merged;
  if (savingsTransfers.added.length) data.savingsTransfers = savingsTransfers.merged;
  if (pocketMoney.added.length) data.pocketMoney = pocketMoney.merged;
  if (pocketSpends.added.length) data.pocketSpends = pocketSpends.merged;

  // The device's own rules keep their order and come first; an incoming rule is added after them
  // unless the device has one with the same text.
  const incomingRules = [
    ...(incoming.categoryRules ?? []),
    ...(incoming.importRules ? rulesFromLegacy(incoming.importRules) : []),
  ];
  if (incomingRules.length) {
    const rules = [...(current.categoryRules ?? [])];
    const has = (text: string) => rules.some((r) => r.text.toLowerCase() === text.toLowerCase());
    for (const rule of incomingRules) {
      if (has(rule.text)) continue;
      rules.push({ ...rule, id: crypto.randomUUID(), categoryId: mapId(rule.categoryId) });
    }
    data.categoryRules = rules;
  }
  if (incoming.categoryKeywords) {
    // Without custom keywords the device uses the defaults, so merge into those, not into nothing.
    const keywords: Record<string, string[]> = {};
    const base = current.categoryKeywords ?? defaultKeywords(current.categories);
    for (const [id, words] of Object.entries(base)) keywords[id] = [...words];
    for (const [id, words] of Object.entries(incoming.categoryKeywords)) {
      const target = mapId(id);
      const have = new Set((keywords[target] ??= []).map((w) => w.toLowerCase()));
      // A keyword belongs to one category, so a word another category has is not added.
      const taken = new Set(
        Object.entries(keywords)
          .filter(([other]) => other !== target)
          .flatMap(([, w]) => w.map((x) => x.toLowerCase())),
      );
      for (const word of words) {
        const key = word.toLowerCase();
        if (have.has(key) || taken.has(key)) continue;
        have.add(key);
        keywords[target].push(word);
      }
    }
    data.categoryKeywords = keywords;
  }
  if (incoming.dismissedBankRefs?.length) {
    data.dismissedBankRefs = [
      ...new Set([...(current.dismissedBankRefs ?? []), ...incoming.dismissedBankRefs]),
    ];
  }
  if (incoming.dismissedRecurring?.length) {
    data.dismissedRecurring = [
      ...new Set([...(current.dismissedRecurring ?? []), ...incoming.dismissedRecurring]),
    ];
  }
  if (incoming.reflections?.length) {
    // The device keeps its own reflection of a month; only months it lacks are taken from the file.
    data.reflections = mergeList(current.reflections ?? [], incoming.reflections).merged;
  }
  if (incoming.forecasts) {
    // The device keeps its own curve of a month; only months it lacks are taken from the file.
    data.forecasts = { ...incoming.forecasts, ...current.forecasts };
  }

  const row = (kind: PreviewKind, added: number, skipped: number): PreviewRow => ({
    kind,
    added,
    removed: 0,
    skipped,
  });
  return {
    mode: 'merge',
    data,
    importedTransactionIds: transactions.added.map((t) => t.id),
    rows: [
      row('categories', newCategories.length, categorySkipped),
      row('transactions', transactions.added.length, transactions.skipped),
      row('deposits', deposits.added.length, deposits.skipped),
      row('recurring', recurring.added.length, recurring.skipped),
      row('goals', goals.added.length, goals.skipped),
      row('savingsTransfers', savingsTransfers.added.length, savingsTransfers.skipped),
      row('pocketMoney', pocketMoney.added.length, pocketMoney.skipped),
      row('pocketSpends', pocketSpends.added.length, pocketSpends.skipped),
    ],
  };
}

import { CategoryRule } from '../data/model';

/** The texts of one booking that rules look at. */
export interface RuleTarget {
  payee: string;
  purpose?: string;
}

/** Lower-cases and collapses whitespace so that texts compare equal across statements. */
export function normalizeText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** True when the rule's text is part of the field it looks at. An empty rule text never matches. */
export function ruleMatches(rule: CategoryRule, target: RuleTarget): boolean {
  const needle = normalizeText(rule.text);
  if (!needle) return false;
  const payee = normalizeText(target.payee).includes(needle);
  const purpose = normalizeText(target.purpose ?? '').includes(needle);
  if (rule.field === 'payee') return payee;
  if (rule.field === 'purpose') return purpose;
  return payee || purpose;
}

/**
 * The first rule in list order that matches and whose category is in `knownCategoryIds`, or
 * `null`. A rule whose category is gone is skipped, so a later rule can still apply.
 */
export function findRule(
  rules: readonly CategoryRule[],
  target: RuleTarget,
  knownCategoryIds: ReadonlySet<string>,
): CategoryRule | null {
  return rules.find((r) => knownCategoryIds.has(r.categoryId) && ruleMatches(r, target)) ?? null;
}

/** The category id the rules assign to the booking, or `null` when no rule applies. */
export function applyRules(
  rules: readonly CategoryRule[],
  target: RuleTarget,
  knownCategoryIds: ReadonlySet<string>,
): string | null {
  return findRule(rules, target, knownCategoryIds)?.categoryId ?? null;
}

/**
 * Turns legacy exact-payee rules into payee rules. Longer texts come first, because as
 * contains-rules a short text would otherwise shadow a longer, more specific one.
 */
export function rulesFromLegacy(importRules: Readonly<Record<string, string>>): CategoryRule[] {
  return Object.entries(importRules)
    .sort(([a], [b]) => b.length - a.length)
    .map(([text, categoryId]) => ({
      id: crypto.randomUUID(),
      field: 'payee',
      text,
      categoryId,
    }));
}

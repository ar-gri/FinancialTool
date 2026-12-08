import { withoutFieldMarkers } from '../data/keywords';
import { CategoryRule, RuleField } from '../data/model';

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

/** A rule the user is asked to create or change after picking a category for a booking. */
export interface RuleOffer {
  /** Id of the rule to change; `null` offers a new payee rule. */
  ruleId: string | null;
  /** What the rule looks for: the booking's payee or, without one, its purpose; or the text of the rule to change. */
  text: string;
  /** Field of the new rule; a payee rule when missing. Unused when `ruleId` is set. */
  field?: RuleField;
  categoryId: string;
}

/**
 * A rule text to pre-fill for a payee: field markers removed, cut before the first word that
 * contains a digit (order and reference numbers). Falls back to the trimmed payee when nothing
 * is left.
 */
export function suggestRuleText(payee: string): string {
  const full = payee.trim();
  const words = withoutFieldMarkers(full).split(/\s+/).filter(Boolean);
  const cut = words.findIndex((w) => /\d/.test(w));
  return (cut === -1 ? words : words.slice(0, cut)).join(' ') || full;
}

/**
 * The offer after the user picked `categoryId` for a booking: change the rule that matches it
 * when that sets another category, else create a payee rule, or a purpose rule when the booking
 * has no payee. `null` without payee and purpose, or when a rule already gives that category.
 */
export function offerFor(
  rules: readonly CategoryRule[],
  target: RuleTarget,
  categoryId: string,
  knownCategoryIds: ReadonlySet<string>,
): RuleOffer | null {
  const matching = findRule(rules, target, knownCategoryIds);
  if (matching) {
    return matching.categoryId === categoryId
      ? null
      : { ruleId: matching.id, text: matching.text, categoryId };
  }
  const payeeText = suggestRuleText(target.payee);
  if (payeeText) return { ruleId: null, text: payeeText, categoryId };
  const purposeText = suggestRuleText(target.purpose ?? '');
  return purposeText ? { ruleId: null, text: purposeText, field: 'purpose', categoryId } : null;
}

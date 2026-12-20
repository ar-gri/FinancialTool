import { Cents, Category, MonthKey, ReflectionMood, Transaction } from '../data/model';
import { TextKey } from '../i18n/en';
import { CategorySpend, categorySpend } from '../data/selectors';

/** The mood choices, worst first; the number is what the reflection stores. */
export const MOODS: readonly ReflectionMood[] = [1, 2, 3, 4, 5];

/** The text key naming a mood, e.g. "Great" for 5. */
export function moodKey(mood: ReflectionMood): TextKey {
  return `reflection.mood.${mood}`;
}

/** A guess counts as a hit when it is within this share of the real amount. */
const HIT_TOLERANCE = 0.1;

/** The categories the user can guess: those with spending in `month`, the largest first. */
export function quizCategories(
  categories: readonly Category[],
  transactions: readonly Transaction[],
  month: MonthKey,
): CategorySpend[] {
  return categorySpend(categories, transactions, month)
    .filter((spend) => spend.spentCents > 0)
    .sort((a, b) => b.spentCents - a.spentCents);
}

/** Guess minus real amount: positive when the user guessed too high, negative when too low. */
export function quizDiff(guess: Cents, actual: Cents): Cents {
  return guess - actual;
}

/** How many of the saved guesses were within the tolerance of what was really spent. */
export function quizScore(
  guesses: Readonly<Record<string, Cents>>,
  spends: readonly CategorySpend[],
): { hits: number; total: number } {
  let hits = 0;
  let total = 0;
  for (const spend of spends) {
    const guess = guesses[spend.category.id];
    if (guess === undefined) continue;
    total++;
    if (Math.abs(quizDiff(guess, spend.spentCents)) <= spend.spentCents * HIT_TOLERANCE) hits++;
  }
  return { hits, total };
}

import { Cents, Goal, IsoDate, SavingsTransfer } from '../data/model';

/** Sum of the transfers assigned to `goal`. */
export function savedCents(goal: Goal, transfers: readonly SavingsTransfer[]): Cents {
  return transfers.filter((t) => t.goalId === goal.id).reduce((sum, t) => sum + t.amountCents, 0);
}

/** Cents still missing to the target; never negative. */
export function remainingCents(goal: Goal, saved: Cents): Cents {
  return Math.max(0, goal.targetCents - saved);
}

/** Share of the target saved, as a whole percent from 0 to 100. */
export function progressPercent(goal: Goal, saved: Cents): number {
  if (goal.targetCents <= 0) return 0;
  return Math.min(100, Math.floor((saved / goal.targetCents) * 100));
}

export function isCompleted(goal: Goal, saved: Cents): boolean {
  return goal.targetCents > 0 && saved >= goal.targetCents;
}

/** Calendar months from the month of `today` to the month of `targetDate`, both counted; at least 1. */
export function monthsLeft(today: IsoDate, targetDate: IsoDate): number {
  const index = (date: IsoDate) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
  return Math.max(1, index(targetDate) - index(today) + 1);
}

/**
 * Amount to put aside each month, rounded up to whole cents: the remaining amount spread over the
 * months up to the target month, this one included. A target date that has passed puts everything
 * on this month. `null` for a goal without a target date; 0 for a completed goal.
 */
export function monthlyCents(goal: Goal, saved: Cents, today: IsoDate): Cents | null {
  if (goal.targetDate === null) return null;
  const remaining = remainingCents(goal, saved);
  return Math.ceil(remaining / monthsLeft(today, goal.targetDate));
}

/** An unfinished goal whose target date has passed. */
export function isOverdue(goal: Goal, saved: Cents, today: IsoDate): boolean {
  return goal.targetDate !== null && !isCompleted(goal, saved) && goal.targetDate < today;
}

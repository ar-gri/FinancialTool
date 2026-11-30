import { Goal, SavingsTransfer } from '../data/model';
import {
  isCompleted,
  isOverdue,
  monthlyCents,
  monthsLeft,
  progressPercent,
  remainingCents,
  savedCents,
} from './goals';

const goal: Goal = { id: 'g', name: 'Trip', targetCents: 100000, targetDate: '2027-02-28' };

describe('goals', () => {
  it('sums only the transfers assigned to the goal', () => {
    const transfers: SavingsTransfer[] = [
      { id: 'a', amountCents: 2500, date: '2026-11-01', goalId: 'g' },
      { id: 'b', amountCents: 1000, date: '2026-11-02', goalId: 'other' },
      { id: 'c', amountCents: 500, date: '2026-11-03' },
      { id: 'd', amountCents: 1500, date: '2026-11-04', goalId: 'g' },
    ];
    expect(savedCents(goal, transfers)).toBe(4000);
    expect(savedCents(goal, [])).toBe(0);
  });

  it('computes remaining and progress, capped at the target', () => {
    expect(remainingCents(goal, 25000)).toBe(75000);
    expect(progressPercent(goal, 25000)).toBe(25);
    expect(progressPercent(goal, 24999)).toBe(24);
    expect(remainingCents(goal, 150000)).toBe(0);
    expect(progressPercent(goal, 150000)).toBe(100);
    expect(progressPercent({ ...goal, targetCents: 0 }, 100)).toBe(0);
  });

  it('is completed exactly when the target is reached', () => {
    expect(isCompleted(goal, 99999)).toBe(false);
    expect(isCompleted(goal, 100000)).toBe(true);
    expect(isCompleted(goal, 120000)).toBe(true);
    expect(isCompleted({ ...goal, targetCents: 0 }, 0)).toBe(false);
  });

  it('counts the current and the target month', () => {
    expect(monthsLeft('2026-11-30', '2027-02-28')).toBe(4);
    expect(monthsLeft('2026-11-05', '2026-11-30')).toBe(1);
    expect(monthsLeft('2026-11-05', '2026-01-10')).toBe(1);
  });

  it('spreads the remaining amount over the months and rounds up', () => {
    expect(monthlyCents(goal, 0, '2026-11-30')).toBe(25000);
    expect(monthlyCents(goal, 0, '2026-12-10')).toBe(33334);
    expect(monthlyCents(goal, 40000, '2026-11-30')).toBe(15000);
  });

  it('has no monthly amount without a target date and none left once completed', () => {
    expect(monthlyCents({ ...goal, targetDate: null }, 0, '2026-11-30')).toBeNull();
    expect(monthlyCents(goal, 100000, '2026-11-30')).toBe(0);
  });

  it('puts everything on this month when the date has passed', () => {
    const late = { ...goal, targetDate: '2026-09-30' };
    expect(monthlyCents(late, 30000, '2026-11-30')).toBe(70000);
    expect(isOverdue(late, 30000, '2026-11-30')).toBe(true);
    expect(isOverdue(late, 100000, '2026-11-30')).toBe(false);
    expect(isOverdue({ ...goal, targetDate: null }, 0, '2026-11-30')).toBe(false);
  });
});

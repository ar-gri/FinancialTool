import { Category, Transaction } from '../data/model';
import { categorySpend } from '../data/selectors';
import { quizCategories, quizDiff, quizScore } from './reflection-quiz';

const category = (id: string): Category => ({
  id,
  name: id,
  icon: 'utensils',
  color: '#fff',
  monthlyLimitCents: null,
});
const expense = (categoryId: string, amountCents: number, date = '2026-11-10'): Transaction => ({
  id: categoryId + amountCents + date,
  amountCents,
  categoryId,
  date,
  note: '',
  source: 'manual',
});

describe('quizCategories', () => {
  it('lists categories with spend in the month, largest first', () => {
    const result = quizCategories(
      [category('a'), category('b'), category('c')],
      [expense('a', 100), expense('b', 900), expense('c', 500, '2026-10-01')],
      '2026-11',
    );
    expect(result.map((s) => s.category.id)).toEqual(['b', 'a']);
  });

  it('is empty when nothing was spent', () => {
    expect(quizCategories([category('a')], [], '2026-11')).toEqual([]);
  });
});

describe('quizDiff', () => {
  it('is positive for a guess that was too high and negative for one too low', () => {
    expect(quizDiff(1500, 1000)).toBe(500);
    expect(quizDiff(400, 1000)).toBe(-600);
  });
});

describe('quizScore', () => {
  it('counts guesses within 10 percent and ignores categories without a guess', () => {
    const spends = categorySpend(
      [category('a'), category('b'), category('c')],
      [expense('a', 1000), expense('b', 1000), expense('c', 1000)],
      '2026-11',
    );
    expect(quizScore({ a: 1050, b: 2000 }, spends)).toEqual({ hits: 1, total: 2 });
  });
});

import { Category, StoreData, Transaction } from '../data/model';
import { emptyData } from '../data/store';
import { badgeStatuses } from './badges';

let n = 0;
const tx = (date: string, amountCents = 1000): Transaction => ({
  id: String(n++),
  amountCents,
  categoryId: 'a',
  date,
  note: '',
  source: 'manual',
});
const cat = (name: string, limit: number | null): Category => ({
  id: name,
  name,
  icon: 'x',
  color: '#fff',
  monthlyLimitCents: limit,
});
const data = (over: Partial<StoreData>): StoreData => ({ ...emptyData(), ...over });
const unlocked = (d: StoreData, today = '2026-11-26') =>
  badgeStatuses(d, today)
    .filter((b) => b.isUnlocked)
    .map((b) => b.id);

describe('badges', () => {
  it('are all locked on an empty store', () => {
    expect(unlocked(emptyData())).toEqual([]);
  });

  it('unlocks First log with one expense', () => {
    expect(unlocked(data({ transactions: [tx('2026-11-26')] }))).toEqual(['first-log']);
  });

  it('unlocks the 7-day streak after 7 days within the daily pace, booked or not', () => {
    const categories = [cat('a', 300000)];
    const transactions = [tx('2026-11-19', 1000), tx('2026-11-25', 1000)];
    // Finished days 19 to 25 are 7; 26 is today.
    expect(unlocked(data({ categories, transactions }), '2026-11-25')).not.toContain('streak-7');
    expect(unlocked(data({ categories, transactions }), '2026-11-26')).toContain('streak-7');
  });

  it('does not extend the streak by bookings that are over the pace', () => {
    const categories = [cat('a', 300000)];
    const transactions = ['19', '20', '21', '22', '23', '24', '25'].map((d) =>
      tx(`2026-11-${d}`, 20000),
    );
    expect(unlocked(data({ categories, transactions }))).not.toContain('streak-7');
  });

  it('unlocks Budget keeper and 100 € saved from finished months only', () => {
    const categories = [cat('a', 50000)];
    const october = data({ categories, transactions: [tx('2026-10-05', 30000)] });
    expect(unlocked(october, '2026-10-31')).not.toContain('budget-keeper');
    expect(unlocked(october, '2026-11-01')).toEqual(
      expect.arrayContaining(['budget-keeper', 'saved-100']),
    );
  });

  it('measures Budget keeper by the variable budgets only, like the boss', () => {
    const categories = [cat('a', 50000), { ...cat('Rent', 100000), variable: false }];
    const transactions = [
      tx('2026-10-05', 30000),
      { ...tx('2026-10-06', 90000), categoryId: 'Rent' },
    ];
    // Total spend 1200 € is over the total budget 1500 €? No: 1200 < 1500, but fixed costs are not counted either way.
    const kept = data({ categories, transactions });
    expect(unlocked(kept)).toEqual(expect.arrayContaining(['budget-keeper', 'saved-100']));
    const over = data({
      categories,
      transactions: [tx('2026-10-05', 60000), { ...tx('2026-10-06', 10000), categoryId: 'Rent' }],
    });
    expect(unlocked(over)).not.toContain('budget-keeper');
  });

  it('does not unlock Budget keeper for an overspent month or without a budget', () => {
    const over = data({
      categories: [cat('a', 50000)],
      transactions: [tx('2026-10-05', 60000)],
    });
    expect(unlocked(over)).not.toContain('budget-keeper');
    const none = data({ categories: [cat('a', null)], transactions: [tx('2026-10-05')] });
    expect(unlocked(none)).not.toContain('budget-keeper');
  });

  it('needs 100 € of savings, summed over months', () => {
    const categories = [cat('a', 50000)];
    const transactions = [tx('2026-09-05', 45000), tx('2026-10-05', 45000)];
    expect(unlocked(data({ categories, transactions }))).toContain('saved-100');
    expect(unlocked(data({ categories, transactions: [tx('2026-10-05', 45000)] }))).not.toContain(
      'saved-100',
    );
  });

  it('does not count months without expenses as saved', () => {
    const d = data({ categories: [cat('a', 50000)], transactions: [tx('2026-01-05', 50000)] });
    expect(unlocked(d, '2026-11-26')).not.toContain('saved-100');
  });

  it('unlocks Trip ready with a limited Travel category', () => {
    expect(unlocked(data({ categories: [cat('Travel', null)] }))).toEqual([]);
    expect(unlocked(data({ categories: [cat('Travel', 10000)] }))).toEqual(['trip-ready']);
  });

  it('unlocks Level 10 at 1458 XP', () => {
    const d = emptyData();
    d.game.xp = 1457;
    expect(unlocked(d)).toEqual([]);
    d.game.xp = 1458;
    expect(unlocked(d)).toEqual(['level-10']);
  });

  it('keeps a stored badge unlocked', () => {
    const d = emptyData();
    d.game.badges = ['first-log'];
    expect(unlocked(d)).toEqual(['first-log']);
  });
});

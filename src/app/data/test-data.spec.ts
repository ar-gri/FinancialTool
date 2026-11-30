import { monthTotal, categorySpend, recentTransactions } from './selectors';
import { seedData } from './test-data';

describe('seedData', () => {
  const data = seedData();

  it('matches the mockup category totals for November 2026', () => {
    const spent = Object.fromEntries(
      categorySpend(data.categories, data.transactions, '2026-11').map((c) => [
        c.category.name,
        c.spentCents,
      ]),
    );
    expect(spent).toEqual({
      Rent: 78000,
      Groceries: 41200,
      Dining: 23700,
      Transport: 11900,
      Subscriptions: 4700,
      Leisure: 8400,
      Health: 11800,
    });
    expect(monthTotal(data.transactions, '2026-11')).toBe(179700);
  });

  it('lists the mockup transactions as the most recent ones', () => {
    expect(recentTransactions(data.transactions, 4).map((t) => t.note)).toEqual([
      'Bio-Laden',
      'REWE Markt',
      'Deutsche Bahn',
      'Spotify',
    ]);
  });

  it('references only existing categories', () => {
    const ids = new Set(data.categories.map((c) => c.id));
    for (const t of data.transactions) expect(ids.has(t.categoryId)).toBe(true);
    for (const r of data.recurring) expect(ids.has(r.categoryId)).toBe(true);
  });
});

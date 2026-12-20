import { Category, STORE_VERSION, StoreData, Transaction } from './model';
import { defaultCategories } from './seed';

const LIMITS: Record<string, number> = {
  rent: 78000,
  groceries: 50000,
  dining: 25000,
  transport: 20000,
  subscriptions: 6000,
  leisure: 20000,
  health: 10000,
};

// The demo data predates `Other`; it only uses the categories that have a limit.
const sampleCategories: Category[] = defaultCategories()
  .filter((c) => c.id in LIMITS)
  .map((c) => ({
    ...c,
    monthlyLimitCents: LIMITS[c.id],
  }));

let nextId = 1;
function tx(
  categoryId: string,
  date: string,
  amountCents: number,
  note: string,
  source: Transaction['source'] = 'manual',
): Transaction {
  return { id: `seed-${nextId++}`, categoryId, date, amountCents, note, source };
}

/**
 * November 2026. Per-category totals match the mockup's category cards
 * (the mockup's 1.842 € headline does not equal the sum of its own cards).
 */
function transactions(): Transaction[] {
  nextId = 1;
  return [
    tx('rent', '2026-11-01', 78000, 'Miete November', 'recurring'),
    tx('groceries', '2026-11-03', 8745, 'Edeka'),
    tx('groceries', '2026-11-08', 12310, 'Wochenmarkt'),
    tx('groceries', '2026-11-15', 9897, 'Lidl'),
    tx('groceries', '2026-11-24', 3148, 'REWE Markt', 'import'),
    tx('groceries', '2026-11-25', 7100, 'Bio-Laden'),
    tx('dining', '2026-11-06', 5880, 'Sushi'),
    tx('dining', '2026-11-13', 8400, 'Brunch'),
    tx('dining', '2026-11-18', 4800, 'Dinner with friends'),
    tx('dining', '2026-11-20', 4620, 'Trattoria Luna', 'import'),
    tx('transport', '2026-11-02', 6410, 'Monatskarte'),
    tx('transport', '2026-11-22', 5490, 'Deutsche Bahn', 'import'),
    tx('subscriptions', '2026-11-12', 1399, 'Streaming', 'recurring'),
    tx('subscriptions', '2026-11-15', 1999, 'Phone plan', 'recurring'),
    tx('subscriptions', '2026-11-21', 1099, 'Spotify', 'import'),
    tx('subscriptions', '2026-11-19', 203, 'App Store'),
    tx('leisure', '2026-11-09', 4400, 'Cinema'),
    tx('leisure', '2026-11-16', 4000, 'Bouldern'),
    tx('health', '2026-11-04', 10565, 'Zahnarzt'),
    tx('health', '2026-11-18', 1235, 'Apotheke am Markt', 'import'),
  ];
}

/** Fixture for specs: the mockup's November 2026 sample data. The app itself starts empty. */
export function seedData(): StoreData {
  return {
    version: STORE_VERSION,
    categories: sampleCategories,
    transactions: transactions(),
    recurring: [
      {
        id: 'rec-rent',
        name: 'Rent',
        amountCents: 78000,
        categoryId: 'rent',
        interval: 'monthly',
        dayOfMonth: 1,
        nextDue: '2026-12-01',
        paused: false,
      },
      {
        id: 'rec-health',
        name: 'Health insurance',
        amountCents: 18900,
        categoryId: 'health',
        interval: 'monthly',
        dayOfMonth: 1,
        nextDue: '2026-12-01',
        paused: false,
      },
      {
        id: 'rec-phone',
        name: 'Phone plan',
        amountCents: 1999,
        categoryId: 'subscriptions',
        interval: 'monthly',
        dayOfMonth: 15,
        nextDue: '2026-12-15',
        paused: false,
      },
      {
        id: 'rec-streaming',
        name: 'Streaming',
        amountCents: 1399,
        categoryId: 'subscriptions',
        interval: 'monthly',
        dayOfMonth: 12,
        nextDue: '2026-12-12',
        paused: false,
      },
      {
        id: 'rec-gym',
        name: 'Gym',
        amountCents: 2990,
        categoryId: 'leisure',
        interval: 'quarterly',
        dayOfMonth: 9,
        nextDue: '2026-12-09',
        paused: false,
      },
      {
        id: 'rec-cloud',
        name: 'Cloud storage',
        amountCents: 9990,
        categoryId: 'subscriptions',
        interval: 'yearly',
        dayOfMonth: 3,
        month: 3,
        nextDue: '2027-03-03',
        paused: false,
      },
    ],
    game: {
      xp: 1240,
      level: 9,
      goldEarned: 620,
      boughtItems: [],
      goldBase: 620,
      goldPaid: {},
      streakDays: 12,
      completedQuests: [],
      badges: [],
      ownedItems: ['hachimaki', 'glasses', 'scarf', 'kasa', 'crown'],
      equipped: { head: 'hachimaki', face: null, neck: 'scarf' },
      boss: {
        month: '2026-11',
        name: 'Waste Oni',
        maxHp: 600,
        hp: 260,
        rewardItem: 'bell',
      },
      pastBosses: [
        { month: '2026-09', name: 'Waste Oni', maxHp: 600, defeated: true, rewardItem: 'crown' },
        { month: '2026-10', name: 'Waste Oni', maxHp: 600, defeated: false, rewardItem: 'mask' },
      ],
    },
    savingsTransfers: [
      { id: 'sav-1', amountCents: 5000, date: '2026-11-08', goalId: 'goal-trip' },
      { id: 'sav-2', amountCents: 10000, date: '2026-11-19' },
    ],
    goals: [
      { id: 'goal-trip', name: 'Japan trip', targetCents: 200000, targetDate: '2027-04-30' },
      { id: 'goal-laptop', name: 'New laptop', targetCents: 120000, targetDate: null },
    ],
    settings: { monthlyBudgetCents: 240000 },
  };
}

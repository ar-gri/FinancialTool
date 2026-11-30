import { InjectionToken, isDevMode } from '@angular/core';
import { Category, STORE_VERSION, StoreData, Transaction } from './model';

/**
 * Whether an empty store is filled with the mockup's sample data. On in `ng serve`
 * and when Electron starts with `KAKEIBO_SEED=1`; off in a normal production run.
 */
export const SEED_ENABLED = new InjectionToken<boolean>('SEED_ENABLED', {
  providedIn: 'root',
  factory: () => isDevMode() || (window.kakeibo?.seed ?? false),
});

const COLORS = {
  apricot: '#f6b26b',
  matcha: '#b5d68c',
  sakura: '#f9c0d0',
  cherry: '#ee7a9b',
  sky: '#9ed6ee',
  wisteria: '#b9a7f0',
};

const sampleCategories: Category[] = [
  { id: 'rent', name: 'Rent', icon: '家', color: COLORS.cherry, monthlyLimitCents: 78000 },
  {
    id: 'groceries',
    name: 'Groceries',
    icon: '菜',
    color: COLORS.apricot,
    monthlyLimitCents: 50000,
  },
  { id: 'dining', name: 'Dining', icon: '食', color: COLORS.sakura, monthlyLimitCents: 25000 },
  {
    id: 'transport',
    name: 'Transport',
    icon: '駅',
    color: COLORS.matcha,
    monthlyLimitCents: 20000,
  },
  {
    id: 'subscriptions',
    name: 'Subscriptions',
    icon: '録',
    color: COLORS.wisteria,
    monthlyLimitCents: 6000,
  },
  { id: 'leisure', name: 'Leisure', icon: '遊', color: COLORS.sky, monthlyLimitCents: 20000 },
  { id: 'health', name: 'Health', icon: '薬', color: COLORS.sky, monthlyLimitCents: 10000 },
];

/** Categories of a fresh install: the sample categories without limits. */
export function defaultCategories(): Category[] {
  return sampleCategories.map((c) => ({ ...c, monthlyLimitCents: null }));
}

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
        startedOn: '2026-11-01',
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

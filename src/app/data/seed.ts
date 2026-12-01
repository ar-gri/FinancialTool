import { Category } from './model';

const COLORS = {
  apricot: '#f6b26b',
  matcha: '#b5d68c',
  sakura: '#f9c0d0',
  cherry: '#ee7a9b',
  sky: '#9ed6ee',
  wisteria: '#b9a7f0',
};

const baseCategories: Category[] = [
  {
    id: 'rent',
    name: 'Rent',
    icon: 'home',
    color: COLORS.cherry,
    monthlyLimitCents: null,
    variable: false,
  },
  {
    id: 'groceries',
    name: 'Groceries',
    icon: 'cart',
    color: COLORS.apricot,
    monthlyLimitCents: null,
    variable: true,
  },
  {
    id: 'dining',
    name: 'Dining',
    icon: 'utensils',
    color: COLORS.sakura,
    monthlyLimitCents: null,
    variable: true,
  },
  {
    id: 'transport',
    name: 'Transport',
    icon: 'train',
    color: COLORS.matcha,
    monthlyLimitCents: null,
    variable: true,
  },
  {
    id: 'subscriptions',
    name: 'Subscriptions',
    icon: 'tv',
    color: COLORS.wisteria,
    monthlyLimitCents: null,
    variable: false,
  },
  {
    id: 'leisure',
    name: 'Leisure',
    icon: 'gamepad',
    color: COLORS.sky,
    monthlyLimitCents: null,
    variable: true,
  },
  {
    id: 'health',
    name: 'Health',
    icon: 'heart',
    color: COLORS.sky,
    monthlyLimitCents: null,
    variable: true,
  },
  // Comdirect sync files purchases without a payee rule under a category named Other.
  {
    id: 'other',
    name: 'Other',
    icon: 'more',
    color: COLORS.matcha,
    monthlyLimitCents: null,
    variable: true,
  },
];

/**
 * The categories the welcome guide recommends. A fresh install has none until the user ticks some.
 * `name` is English; the guide looks up `category.default.<id>` for the UI language.
 */
export function defaultCategories(): Category[] {
  return baseCategories.map((c) => ({ ...c }));
}

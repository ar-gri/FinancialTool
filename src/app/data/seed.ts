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
  { id: 'rent', name: 'Rent', icon: '家', color: COLORS.cherry, monthlyLimitCents: null },
  {
    id: 'groceries',
    name: 'Groceries',
    icon: '菜',
    color: COLORS.apricot,
    monthlyLimitCents: null,
  },
  { id: 'dining', name: 'Dining', icon: '食', color: COLORS.sakura, monthlyLimitCents: null },
  {
    id: 'transport',
    name: 'Transport',
    icon: '駅',
    color: COLORS.matcha,
    monthlyLimitCents: null,
  },
  {
    id: 'subscriptions',
    name: 'Subscriptions',
    icon: '録',
    color: COLORS.wisteria,
    monthlyLimitCents: null,
  },
  { id: 'leisure', name: 'Leisure', icon: '遊', color: COLORS.sky, monthlyLimitCents: null },
  { id: 'health', name: 'Health', icon: '薬', color: COLORS.sky, monthlyLimitCents: null },
  // Comdirect sync files purchases without a payee rule under a category named Other.
  { id: 'other', name: 'Other', icon: '他', color: COLORS.matcha, monthlyLimitCents: null },
];

/**
 * The categories the welcome guide recommends. A fresh install has none until the user ticks some.
 * `name` is English; the guide looks up `category.default.<id>` for the UI language.
 */
export function defaultCategories(): Category[] {
  return baseCategories.map((c) => ({ ...c }));
}

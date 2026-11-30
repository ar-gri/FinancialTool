export interface NavEntry {
  path: string;
  label: string;
  icon: string;
  title: string;
  /** Whether the view shows data of the selected month, and so the header month switcher. */
  usesMonth: boolean;
}

export const NAV_ENTRIES: readonly NavEntry[] = [
  { path: 'overview', label: 'Overview', icon: '◐', title: 'Overview', usesMonth: true },
  { path: 'categories', label: 'Categories', icon: '色', title: 'Categories', usesMonth: true },
  {
    path: 'transactions',
    label: 'Transactions',
    icon: '帳',
    title: 'Transactions',
    usesMonth: false,
  },
  { path: 'recurring', label: 'Recurring', icon: '↻', title: 'Recurring', usesMonth: false },
  { path: 'import', label: 'Import', icon: '取', title: 'Import', usesMonth: false },
  { path: 'budgets', label: 'Budgets', icon: '枠', title: 'Budgets', usesMonth: true },
  { path: 'quests', label: 'Quests', icon: '星', title: 'Quests', usesMonth: false },
  { path: 'comdirect', label: 'Comdirect', icon: '銀', title: 'Comdirect', usesMonth: false },
  { path: 'annual', label: 'Annual', icon: '年', title: '2026 at a glance', usesMonth: false },
  { path: 'boss-battle', label: 'Boss battle', icon: '鬼', title: 'Boss battle', usesMonth: false },
  { path: 'goals', label: 'Goals', icon: '貯', title: 'Savings goals', usesMonth: false },
  { path: 'wardrobe', label: 'Wardrobe', icon: '衣', title: 'Wardrobe', usesMonth: false },
];

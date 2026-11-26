export interface NavEntry {
  path: string;
  label: string;
  icon: string;
  title: string;
}

export const NAV_ENTRIES: readonly NavEntry[] = [
  { path: 'overview', label: 'Overview', icon: '◐', title: 'Overview' },
  { path: 'categories', label: 'Categories', icon: '色', title: 'Categories' },
  { path: 'recurring', label: 'Recurring', icon: '↻', title: 'Recurring' },
  { path: 'import', label: 'Import', icon: '取', title: 'Import' },
  { path: 'budgets', label: 'Budgets', icon: '枠', title: 'Budgets' },
  { path: 'annual', label: 'Annual', icon: '年', title: '2026 at a glance' },
  { path: 'boss-battle', label: 'Boss battle', icon: '鬼', title: 'Boss battle' },
  { path: 'wardrobe', label: 'Wardrobe', icon: '衣', title: 'Wardrobe' },
];

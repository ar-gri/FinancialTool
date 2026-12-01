export interface NavEntry {
  path: string;
  /** Text key, translated by the template. */
  label: string;
  icon: string;
  /** Text key, translated by `viewTitle`. */
  title: string;
  /** Whether the view shows data of the selected month, and so the header month switcher. */
  usesMonth: boolean;
}

export const NAV_ENTRIES: readonly NavEntry[] = [
  { path: 'overview', label: 'nav.overview', icon: '◐', title: 'nav.overview', usesMonth: true },
  {
    path: 'categories',
    label: 'nav.categories',
    icon: '色',
    title: 'nav.categories',
    usesMonth: true,
  },
  {
    path: 'transactions',
    label: 'nav.transactions',
    icon: '帳',
    title: 'nav.transactions',
    usesMonth: false,
  },
  {
    path: 'recurring',
    label: 'nav.recurring',
    icon: '↻',
    title: 'nav.recurring',
    usesMonth: false,
  },
  { path: 'import', label: 'nav.import', icon: '取', title: 'nav.import', usesMonth: false },
  { path: 'budgets', label: 'nav.budgets', icon: '枠', title: 'nav.budgets', usesMonth: true },
  { path: 'quests', label: 'nav.quests', icon: '星', title: 'nav.quests', usesMonth: false },
  {
    path: 'comdirect',
    label: 'nav.comdirect',
    icon: '銀',
    title: 'nav.comdirect',
    usesMonth: false,
  },
  { path: 'annual', label: 'nav.annual', icon: '年', title: 'nav.annualTitle', usesMonth: false },
  {
    path: 'boss-battle',
    label: 'nav.bossBattle',
    icon: '鬼',
    title: 'nav.bossBattle',
    usesMonth: false,
  },
  { path: 'goals', label: 'nav.goals', icon: '貯', title: 'nav.goalsTitle', usesMonth: false },
  { path: 'wardrobe', label: 'nav.wardrobe', icon: '衣', title: 'nav.wardrobe', usesMonth: false },
];

export type NavGroup = 'money' | 'bank' | 'play';

/** Heading order of the More sheet, with the entry paths of each group in display order. */
export const NAV_GROUPS: readonly { id: NavGroup; label: string; paths: readonly string[] }[] = [
  { id: 'money', label: 'nav.group.money', paths: ['recurring', 'annual', 'transfer', 'goals'] },
  { id: 'bank', label: 'nav.group.bank', paths: ['import', 'comdirect', 'sync', 'rules'] },
  { id: 'play', label: 'nav.group.play', paths: ['quests', 'boss-battle', 'wardrobe', 'shop'] },
];

export interface NavEntry {
  path: string;
  /** Text key, translated by the template. */
  label: string;
  icon: string;
  /** Text key, translated by `viewTitle`. */
  title: string;
  /** Whether the view shows data of the selected month, and so the header month switcher. */
  usesMonth: boolean;
  /** Shown only where the shell can sync devices (phone and desktop app). */
  needsSync?: boolean;
}

export const NAV_ENTRIES: readonly NavEntry[] = [
  { path: 'overview', label: 'nav.overview', icon: 'pie', title: 'nav.overview', usesMonth: true },
  { path: 'budgets', label: 'nav.budgets', icon: 'target', title: 'nav.budgets', usesMonth: true },
  {
    path: 'transactions',
    label: 'nav.transactions',
    icon: 'list',
    title: 'nav.transactions',
    usesMonth: false,
  },
  {
    path: 'recurring',
    label: 'nav.recurring',
    icon: 'repeat',
    title: 'nav.recurring',
    usesMonth: false,
  },
  { path: 'import', label: 'nav.import', icon: 'download', title: 'nav.import', usesMonth: false },
  { path: 'rules', label: 'nav.rules', icon: 'rules', title: 'nav.rules', usesMonth: false },
  { path: 'quests', label: 'nav.quests', icon: 'star', title: 'nav.quests', usesMonth: false },
  {
    path: 'comdirect',
    label: 'nav.comdirect',
    icon: 'bank',
    title: 'nav.comdirect',
    usesMonth: false,
  },
  {
    path: 'annual',
    label: 'nav.annual',
    icon: 'calendar',
    title: 'nav.annualTitle',
    usesMonth: false,
  },
  {
    path: 'boss-battle',
    label: 'nav.bossBattle',
    icon: 'skull',
    title: 'nav.bossBattle',
    usesMonth: false,
  },
  { path: 'goals', label: 'nav.goals', icon: 'piggy', title: 'nav.goalsTitle', usesMonth: false },
  {
    path: 'wardrobe',
    label: 'nav.wardrobe',
    icon: 'shirt',
    title: 'nav.wardrobe',
    usesMonth: false,
  },
  { path: 'shop', label: 'nav.shop', icon: 'cart', title: 'nav.shop', usesMonth: false },
  {
    path: 'transfer',
    label: 'nav.transfer',
    icon: 'transfer',
    title: 'nav.transfer',
    usesMonth: false,
  },
  {
    path: 'sync',
    label: 'nav.sync',
    icon: 'cloud',
    title: 'nav.sync',
    usesMonth: false,
    needsSync: true,
  },
];

export const en = {
  'nav.overview': 'Overview',
  'nav.categories': 'Categories',
  'nav.recurring': 'Recurring',
  'nav.import': 'Import',
  'nav.budgets': 'Budgets',
  'nav.quests': 'Quests',
  'nav.annual': 'Annual',
  'nav.bossBattle': 'Boss battle',
  'nav.wardrobe': 'Wardrobe',
  'shell.theme': 'Theme',
  'shell.language': 'Language',
  'language.en': 'English',
  'language.de': 'Deutsch',
} satisfies Record<string, string>;

export type TextKey = keyof typeof en;

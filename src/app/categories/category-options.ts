/** Colors offered in the category editor. Keep in sync with the `--cat-*` tokens in `styles.css`. */
export const CATEGORY_COLORS: readonly { name: string; value: string }[] = [
  { name: 'Cherry', value: '#ee7a9b' },
  { name: 'Apricot', value: '#f6b26b' },
  { name: 'Lemon', value: '#f7e08a' },
  { name: 'Matcha', value: '#b5d68c' },
  { name: 'Mint', value: '#a8e0c8' },
  { name: 'Sky', value: '#9ed6ee' },
  { name: 'Wisteria', value: '#b9a7f0' },
  { name: 'Sakura', value: '#f9c0d0' },
];

/** Icons offered in the category editor, from the mockup. */
export const CATEGORY_GLYPHS: readonly string[] = '菜食家駅遊薬録服旅本猫花'.split('');

/** `YYYY-MM` of the local calendar month containing `now`. */
export function monthKeyOf(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

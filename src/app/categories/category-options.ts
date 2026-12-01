import { IconName } from '../ui/icons';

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

/** Icons offered in the category editor. */
export const CATEGORY_ICONS: readonly IconName[] = [
  'cart',
  'utensils',
  'home',
  'train',
  'gamepad',
  'heart',
  'tv',
  'shirt',
  'plane',
  'book',
  'paw',
  'flower',
];

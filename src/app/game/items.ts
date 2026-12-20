import { EquipSlot, GameState } from '../data/model';
import { TextKey } from '../i18n/en';
import { englishTranslate, Translate } from '../i18n/translate';

export interface WardrobeItem {
  /** Matches the id the `Mochi` component draws. */
  id: string;
  name: string;
  slot: EquipSlot;
  /** Gold price. Items without one cannot be bought: only a boss kill hands them out. */
  price?: number;
  /** How a boss-only item is won, shown while it is locked. */
  hint?: string;
}

export const WARDROBE_ITEMS: readonly WardrobeItem[] = [
  { id: 'hachimaki', name: 'Hachimaki', slot: 'head', price: 150 },
  { id: 'glasses', name: 'Round glasses', slot: 'face', price: 200 },
  { id: 'scarf', name: 'Matcha scarf', slot: 'neck', price: 250 },
  { id: 'kasa', name: 'Straw kasa', slot: 'head', price: 300 },
  { id: 'partyhat', name: 'Party hat', slot: 'head', price: 300 },
  { id: 'sunglasses', name: 'Sunglasses', slot: 'face', price: 400 },
  { id: 'medal', name: 'Gold medal', slot: 'neck', price: 400 },
  { id: 'xmas-hoodie', name: 'Christmas dachshund hoodie', slot: 'body', price: 500 },
  { id: 'bowtie', name: 'Red bow tie', slot: 'neck', price: 600 },
  {
    id: 'crown',
    name: 'Gold crown',
    slot: 'head',
    hint: 'Defeat the boss of January, May or September',
  },
  {
    id: 'mask',
    name: 'Fox mask',
    slot: 'face',
    hint: 'Defeat the boss of February, June or October',
  },
  {
    id: 'bell',
    name: 'Golden bell',
    slot: 'neck',
    hint: 'Defeat the boss of March, July or November',
  },
  {
    id: 'lantern',
    name: 'Paper lantern',
    slot: 'body',
    hint: 'Defeat the boss of April, August or December',
  },
];

/**
 * Equips an owned item, replacing whatever is in its slot, or unequips it when it is already
 * worn. Returns the same object for an unowned or unknown id.
 */
export function toggleEquipped(game: GameState, id: string): GameState {
  const item = WARDROBE_ITEMS.find((i) => i.id === id);
  if (!item || !game.ownedItems.includes(id)) return game;
  const worn = game.equipped[item.slot] === id;
  return { ...game, equipped: { ...game.equipped, [item.slot]: worn ? null : id } };
}

/** `Wearing Hachimaki, Round glasses` in slot order, or `Wearing nothing`. */
export function wearingSummary(
  equipped: GameState['equipped'],
  t: Translate = englishTranslate,
): string {
  const names = (['head', 'face', 'neck', 'body'] as const)
    .map((slot) => WARDROBE_ITEMS.find((i) => i.id === equipped[slot])?.id)
    .filter((id): id is string => !!id)
    .map((id) => t(`item.${id}.name` as TextKey));
  return names.length
    ? t('wardrobe.wearing', { items: names.join(', ') })
    : t('wardrobe.wearingNothing');
}

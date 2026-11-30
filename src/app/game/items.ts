import { EquipSlot, GameState } from '../data/model';
import { en, TextKey } from '../i18n/en';

export interface WardrobeItem {
  /** Matches the id the `Mochi` component draws. */
  id: string;
  name: string;
  slot: EquipSlot;
  /** How the item is unlocked, shown while it is locked. */
  hint: string;
}

export const WARDROBE_ITEMS: readonly WardrobeItem[] = [
  { id: 'hachimaki', name: 'Hachimaki', slot: 'head', hint: 'Reach level 3' },
  { id: 'kasa', name: 'Straw kasa', slot: 'head', hint: 'Log a 7-day streak' },
  { id: 'crown', name: 'Gold crown', slot: 'head', hint: 'Defeat a monthly boss' },
  { id: 'glasses', name: 'Round glasses', slot: 'face', hint: 'Complete 3 quests' },
  { id: 'scarf', name: 'Matcha scarf', slot: 'neck', hint: 'Unlock 3 badges' },
  { id: 'bowtie', name: 'Red bow tie', slot: 'neck', hint: 'Reach level 10' },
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

export type Translate = (key: TextKey, params?: Record<string, string | number>) => string;

const english: Translate = (key, params) =>
  en[key].replace(/\{(\w+)\}/g, (match, name: string) => String(params?.[name] ?? match));

/** `Wearing Hachimaki, Round glasses` in slot order, or `Wearing nothing`. */
export function wearingSummary(equipped: GameState['equipped'], t: Translate = english): string {
  const names = (['head', 'face', 'neck'] as const)
    .map((slot) => WARDROBE_ITEMS.find((i) => i.id === equipped[slot])?.id)
    .filter((id): id is string => !!id)
    .map((id) => t(`item.${id}.name` as TextKey));
  return names.length
    ? t('wardrobe.wearing', { items: names.join(', ') })
    : t('wardrobe.wearingNothing');
}

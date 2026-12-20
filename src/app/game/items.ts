import { EquipSlot, GameState, IsoDate, StoreData } from '../data/model';
import { TextKey } from '../i18n/en';
import { englishTranslate, Translate } from '../i18n/translate';
import { keptDays, longestStreak } from './streak';

export interface WardrobeItem {
  /** Matches the id the `Mochi` component draws. */
  id: string;
  name: string;
  slot: EquipSlot;
  /** How the item is unlocked, shown while it is locked. */
  hint: string;
  /**
   * Unlock rule checked on every reconcile. Items without one are handed out elsewhere, such as
   * the boss reward.
   */
  unlocked?(data: StoreData, today: IsoDate): boolean;
  /** How far the user is, for the progress hint while locked. Items without one show no bar. */
  progress?(data: StoreData, today: IsoDate): { current: number; target: number };
}

/** A progress rule that counts `current()` up to `target`. */
function counting(
  target: number,
  current: (data: StoreData, today: IsoDate) => number,
): NonNullable<WardrobeItem['progress']> {
  return (data, today) => ({ current: Math.min(target, current(data, today)), target });
}

const streakDays = (data: StoreData, today: IsoDate) => longestStreak(keptDays(data, today));
const importedByUser = (data: StoreData) =>
  data.transactions.filter((t) => t.source === 'import' && t.categorizedByUser).length;

export const WARDROBE_ITEMS: readonly WardrobeItem[] = [
  {
    id: 'hachimaki',
    name: 'Hachimaki',
    slot: 'head',
    hint: 'Reach level 3',
    unlocked: (data) => data.game.level >= 3,
    progress: counting(3, (data) => data.game.level),
  },
  {
    id: 'kasa',
    name: 'Straw kasa',
    slot: 'head',
    hint: 'Reach a 7-day streak',
    unlocked: (data, today) => streakDays(data, today) >= 7,
    progress: counting(7, streakDays),
  },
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
  {
    id: 'glasses',
    name: 'Round glasses',
    slot: 'face',
    hint: 'Complete 3 quests',
    progress: counting(3, (data) => data.game.completedQuests.length),
  },
  {
    id: 'scarf',
    name: 'Matcha scarf',
    slot: 'neck',
    hint: 'Unlock 3 badges',
    progress: counting(3, (data) => data.game.badges.length),
  },
  {
    id: 'bowtie',
    name: 'Red bow tie',
    slot: 'neck',
    hint: 'Reach level 10',
    unlocked: (data) => data.game.level >= 10,
    progress: counting(10, (data) => data.game.level),
  },
  {
    id: 'xmas-hoodie',
    name: 'Christmas dachshund hoodie',
    slot: 'body',
    hint: 'Log an expense in December',
    unlocked: (data) => data.transactions.some((t) => t.date.slice(5, 7) === '12'),
  },
  {
    id: 'partyhat',
    name: 'Party hat',
    slot: 'head',
    hint: 'Categorize 25 imported items yourself',
    unlocked: (data) => importedByUser(data) >= 25,
    progress: counting(25, importedByUser),
  },
  {
    id: 'sunglasses',
    name: 'Sunglasses',
    slot: 'face',
    hint: 'Reach a 14-day streak',
    unlocked: (data, today) => streakDays(data, today) >= 14,
    progress: counting(14, streakDays),
  },
  {
    id: 'medal',
    name: 'Gold medal',
    slot: 'neck',
    hint: 'Finish a month within the variable budgets',
    unlocked: (data) => data.game.badges.includes('budget-keeper'),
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

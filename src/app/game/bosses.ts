import { TextKey } from '../i18n/en';
import { Translate } from '../i18n/translate';

/** The group of a boss; it matches the reward item of the months in which the boss can appear. */
export type BossGroup = 'crown' | 'mask' | 'bell' | 'lantern';

/** The stored id of a boss is its `name` field; the Waste Oni keeps its old name. */
export type BossId =
  | 'Waste Oni'
  | 'tanuki'
  | 'kitsune'
  | 'kappa'
  | 'nurikabe'
  | 'tsukumogami'
  | 'kuchisake'
  | 'jorogumo'
  | 'baku'
  | 'moldy-mochi'
  | 'hungry-mochi'
  | 'daifuku-thief';

export interface BossDef {
  id: BossId;
  group: BossGroup;
  /** Key part of the texts `boss.<slug>.name`, `.desc` and `.taunt`. */
  slug: string;
}

export const BOSS_NAME: BossId = 'Waste Oni';

const def = (id: BossId, group: BossGroup, slug: string = id): BossDef => ({ id, group, slug });

export const BOSSES: readonly BossDef[] = [
  def('Waste Oni', 'crown', 'oni'),
  def('kuchisake', 'crown'),
  def('hungry-mochi', 'crown'),
  def('tanuki', 'mask'),
  def('kitsune', 'mask'),
  def('jorogumo', 'mask'),
  def('moldy-mochi', 'mask'),
  def('kappa', 'bell'),
  def('nurikabe', 'bell'),
  def('baku', 'bell'),
  def('tsukumogami', 'lantern'),
  def('daifuku-thief', 'lantern'),
];

/** The boss with this stored name; undefined for an unknown or custom name. */
export function bossDef(name: string): BossDef | undefined {
  return BOSSES.find((b) => b.id === name);
}

/** The bosses that can appear in months with the reward `group`. */
export function bossesOfGroup(group: string): BossDef[] {
  return BOSSES.filter((b) => b.group === group);
}

/** Key prefix of a boss's texts, for example `boss.tanuki`; undefined for an unknown name. */
export function bossTextKey(name: string): string | undefined {
  const def = bossDef(name);
  return def ? `boss.${def.slug}` : undefined;
}

/** The translated name of a boss; an unknown or custom stored name is shown as it is. */
export function bossLabel(name: string, t: Translate): string {
  const key = bossTextKey(name);
  if (!key) return name;
  return t((name === BOSS_NAME ? 'boss.name' : `${key}.name`) as TextKey);
}

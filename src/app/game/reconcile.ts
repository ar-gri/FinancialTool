import { GameState, IsoDate, StoreData } from '../data/model';
import { badgeStatuses } from './badges';
import { questStatuses } from './quests';
import { currentStreak, loggedDays } from './streak';
import { levelForXp } from './xp';

export type GameEvent =
  | { kind: 'level-up'; level: number }
  | { kind: 'quest'; name: string; rewardXp: number }
  | { kind: 'badge'; name: string };

/**
 * Brings the persisted game state in line with the data: pays out newly completed quests,
 * unlocks badges and refreshes level and streak. Returns the same `game` object when nothing
 * changed, so the caller can skip the write.
 */
export function reconcileGame(
  data: StoreData,
  today: IsoDate,
): { game: GameState; events: GameEvent[] } {
  const old = data.game;
  const events: GameEvent[] = [];

  const newQuests = questStatuses(data, today).filter(
    (q) => q.done && !old.completedQuests.includes(q.id),
  );
  const xp = old.xp + newQuests.reduce((sum, q) => sum + q.rewardXp, 0);
  const completedQuests = [...old.completedQuests, ...newQuests.map((q) => q.id)];
  for (const q of newQuests) events.push({ kind: 'quest', name: q.name, rewardXp: q.rewardXp });

  const level = levelForXp(xp);
  if (level > old.level) events.push({ kind: 'level-up', level });

  const afterQuests: StoreData = { ...data, game: { ...old, xp, level, completedQuests } };
  const newBadges = badgeStatuses(afterQuests, today).filter(
    (b) => b.isUnlocked && !old.badges.includes(b.id),
  );
  for (const b of newBadges) events.push({ kind: 'badge', name: b.name });

  const streakDays = currentStreak(loggedDays(data.transactions), today);
  const unchanged =
    xp === old.xp &&
    level === old.level &&
    streakDays === old.streakDays &&
    newBadges.length === 0 &&
    newQuests.length === 0;
  if (unchanged) return { game: old, events };

  const badges = [...old.badges, ...newBadges.map((b) => b.id)];
  return { game: { ...old, xp, level, streakDays, completedQuests, badges }, events };
}

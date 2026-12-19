import { computed, Injectable, InjectionToken, signal } from '@angular/core';

export type GameEventKind = 'expense-added' | 'game-update';

export interface GameEvent {
  kind: GameEventKind;
  /** Text for the bubble; without it the bubble picks a generic cheer. */
  text?: string;
  /** XP the event gave; the add-expense moment floats it up from the add button. */
  xp?: number;
  /** Category the expense went to; its budget bar pulses. */
  categoryId?: string;
  /** Increases with every event, so two events of the same kind in a row are still distinct. */
  seq: number;
}

export type CelebrationKind = 'boss-defeated' | 'boss-escaped' | 'level-up' | 'quest' | 'item';

/** Biggest first: when several play at once, the best news comes first. */
const CELEBRATION_RANK: Record<CelebrationKind, number> = {
  'boss-defeated': 4,
  'level-up': 3,
  'boss-escaped': 2,
  quest: 1,
  item: 0,
};

/** A big win that gets the full-screen celebration instead of a line in the bubble. */
export interface Celebration {
  kind: CelebrationKind;
  /** The big number or mark, for example `10` or `+50 XP`. */
  badge: string;
  /** Name of the quest, boss or item; empty for a level-up. */
  detail?: string;
  /** Wardrobe item id the celebration reveals, worn by Mochi on the card. */
  rewardItem?: string;
}

/** A queued celebration; `id` tells two equal ones apart. */
export type QueuedCelebration = Celebration & { id: number };

/** Things that happen in the app that the mascot reacts to. */
@Injectable({ providedIn: 'root' })
export class GameEvents {
  private seq = 0;
  private readonly last = signal<GameEvent | null>(null);

  /** The most recent event; `null` until the first one. */
  readonly latest = this.last.asReadonly();

  private nextId = 0;
  private readonly queue = signal<QueuedCelebration[]>([]);

  /** The celebration on screen now; the rest wait behind it. */
  readonly celebration = computed(() => this.queue()[0] ?? null);
  /** How many celebrations wait behind the current one. */
  readonly waiting = computed(() => Math.max(0, this.queue().length - 1));

  /** Queues celebrations to play one after another, biggest first within this batch. */
  celebrate(items: Celebration[]): void {
    if (items.length === 0) return;
    const sorted = [...items].sort((a, b) => CELEBRATION_RANK[b.kind] - CELEBRATION_RANK[a.kind]);
    this.queue.update((q) => [...q, ...sorted.map((c) => ({ ...c, id: ++this.nextId }))]);
  }

  /** Closes the current celebration and moves on to the next. */
  dismissCelebration(): void {
    this.queue.update((q) => q.slice(1));
  }

  emit(kind: GameEventKind, text?: string, extra: Pick<GameEvent, 'xp' | 'categoryId'> = {}): void {
    this.last.set({ kind, text, ...extra, seq: ++this.seq });
  }
}

/** How long the sidebar bubble shows a cheer message after a game event. */
export const CHEER_DURATION_MS = new InjectionToken<number>('CHEER_DURATION_MS', {
  factory: () => 4000,
});

import { effect, inject, Injectable, InjectionToken, signal, untracked } from '@angular/core';
import { Store } from '../data/store';
import { isoDay } from './days';
import { GameEvent, reconcileGame } from './reconcile';

/** The clock; tests replace it. */
export const NOW = new InjectionToken<() => Date>('NOW', {
  providedIn: 'root',
  factory: () => () => new Date(),
});

const BUBBLE_MS = 8000;

function describeEvent(event: GameEvent): string {
  switch (event.kind) {
    case 'level-up':
      return `Level up! You are now level ${event.level}.`;
    case 'quest':
      return `Quest done: ${event.name} (+${event.rewardXp} XP)`;
    case 'badge':
      return `Badge unlocked: ${event.name}`;
  }
}

/**
 * Keeps the game state in the store current and tells the mascot what happened.
 * Inject it once at startup so its effect runs.
 */
@Injectable({ providedIn: 'root' })
export class Game {
  private readonly store = inject(Store);
  private readonly now = inject(NOW);
  private readonly lines = signal<string[]>([]);
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** XP at the end of the last run; `null` before the first run, which must not announce XP. */
  private lastXp: number | null = null;
  /** Level at the end of the last run; `null` before the first run. */
  private lastLevel: number | null = null;

  /** What the mascot bubble says; empty hides the bubble. */
  readonly message = this.lines.asReadonly();

  /** Today as `YYYY-MM-DD`; read fresh so a new day shows once anything changes. */
  today(): string {
    return isoDay(this.now());
  }

  constructor() {
    effect(() => {
      const data = this.store.data();
      untracked(() => {
        const { game, events } = reconcileGame(data, this.today());
        const lines: string[] = [];
        if (this.lastXp !== null && data.game.xp > this.lastXp) {
          lines.push(`+${data.game.xp - this.lastXp} XP`);
        }
        // The store already raises the level with expense XP, so level-ups are detected here
        // against the previous run instead of from the reconcile events.
        lines.push(...events.filter((e) => e.kind !== 'level-up').map(describeEvent));
        if (this.lastLevel !== null && game.level > this.lastLevel) {
          lines.push(describeEvent({ kind: 'level-up', level: game.level }));
        }
        this.lastXp = game.xp;
        this.lastLevel = game.level;
        if (game !== data.game) this.store.update((d) => ({ ...d, game }));
        if (lines.length > 0) this.say(lines);
      });
    });
  }

  private say(lines: string[]): void {
    this.lines.set(lines);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.lines.set([]), BUBBLE_MS);
  }
}

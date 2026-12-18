import { Injectable, InjectionToken, signal } from '@angular/core';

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

/** Things that happen in the app that the mascot reacts to. */
@Injectable({ providedIn: 'root' })
export class GameEvents {
  private seq = 0;
  private readonly last = signal<GameEvent | null>(null);

  /** The most recent event; `null` until the first one. */
  readonly latest = this.last.asReadonly();

  emit(kind: GameEventKind, text?: string, extra: Pick<GameEvent, 'xp' | 'categoryId'> = {}): void {
    this.last.set({ kind, text, ...extra, seq: ++this.seq });
  }
}

/** How long the sidebar bubble shows a cheer message after a game event. */
export const CHEER_DURATION_MS = new InjectionToken<number>('CHEER_DURATION_MS', {
  factory: () => 4000,
});

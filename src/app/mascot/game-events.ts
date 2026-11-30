import { Injectable, InjectionToken, signal } from '@angular/core';

export type GameEventKind = 'expense-added' | 'game-update';

export interface GameEvent {
  kind: GameEventKind;
  /** Text for the bubble; without it the bubble picks a generic cheer. */
  text?: string;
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

  emit(kind: GameEventKind, text?: string): void {
    this.last.set({ kind, text, seq: ++this.seq });
  }
}

/** How long the sidebar bubble shows a cheer message after a game event. */
export const CHEER_DURATION_MS = new InjectionToken<number>('CHEER_DURATION_MS', {
  factory: () => 4000,
});

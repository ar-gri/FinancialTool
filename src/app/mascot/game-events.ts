import { Injectable, signal } from '@angular/core';

export type GameEventKind = 'expense-added';

export interface GameEvent {
  kind: GameEventKind;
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

  emit(kind: GameEventKind): void {
    this.last.set({ kind, seq: ++this.seq });
  }
}

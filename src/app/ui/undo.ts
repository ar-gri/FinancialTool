import { inject, Injectable, signal } from '@angular/core';
import { Reversible } from '../data/store';
import { I18n } from '../i18n/i18n';

/** How long the Undo snackbar stays. */
export const UNDO_MS = 6000;

/** The message the snackbar shows and the function its Undo button runs. */
export interface UndoOffer {
  message: string;
  undo: () => void;
}

/** Holds the one action the user can still take back; a newer action replaces an older one. */
@Injectable({ providedIn: 'root' })
export class Undo {
  private readonly offer = signal<UndoOffer | null>(null);
  private readonly i18n = inject(I18n);
  private timer: ReturnType<typeof setTimeout> | null = null;

  readonly current = this.offer.asReadonly();

  /** Shows the snackbar for `UNDO_MS`, replacing an earlier offer. */
  show(message: string, undo: () => void): void {
    this.clearTimer();
    this.offer.set({ message, undo });
    this.timer = setTimeout(() => this.dismiss(), UNDO_MS);
  }

  /** Offers to take back a deletion; does nothing when `change` is `null`. */
  afterDelete(change: Reversible | null): void {
    this.offerFor(change, 'undo.deletedOne', 'undo.deletedMany');
  }

  /** Offers to take back a category change; does nothing when `change` is `null`. */
  afterRecategorize(change: Reversible | null): void {
    this.offerFor(change, 'undo.recategorizedOne', 'undo.recategorizedMany');
  }

  /** Offers to take back a rule applied to stored transactions; does nothing when `change` is `null`. */
  afterRuleApplied(change: Reversible | null): void {
    this.offerFor(change, 'rules.appliedOne', 'rules.appliedMany');
  }

  private offerFor(
    change: Reversible | null,
    one: 'undo.deletedOne' | 'undo.recategorizedOne' | 'rules.appliedOne',
    many: 'undo.deletedMany' | 'undo.recategorizedMany' | 'rules.appliedMany',
  ): void {
    if (!change) return;
    const message = this.i18n.t(change.count === 1 ? one : many, { count: change.count });
    this.show(message, change.undo);
  }

  /** Runs the pending undo, if any, and hides the snackbar. */
  run(): void {
    const offer = this.offer();
    this.dismiss();
    offer?.undo();
  }

  /** Hides the snackbar without undoing. */
  dismiss(): void {
    this.clearTimer();
    this.offer.set(null);
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}

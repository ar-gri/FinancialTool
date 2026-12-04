import { Component, input, output } from '@angular/core';
import { focusSheetOnPhone } from './sheet-focus';
import { TPipe } from '../i18n/t.pipe';

/**
 * Follows an accepted rule offer: asks whether to move the stored transactions the rule decides
 * to its category, or, once that ran, says how many changed.
 */
@Component({
  selector: 'app-rule-apply',
  imports: [TPipe],
  styleUrl: './rule-offer.css',
  host: {
    '(click)': 'onBackdrop($event)',
    '(document:keydown.escape)': 'dismissed.emit()',
  },
  template: `
    <div class="offer" data-testid="rule-apply" role="dialog" aria-modal="false">
      @if (done() === null) {
        <span>{{
          (count() === 1 ? 'rules.applyAskOne' : 'rules.applyAskMany') | t: { count: count() }
        }}</span>
        <button type="button" class="accept" data-testid="apply-existing" (click)="apply.emit()">
          {{ 'rules.applyButton' | t }}
        </button>
        <button type="button" class="ghost" data-testid="apply-dismiss" (click)="dismissed.emit()">
          {{ 'rules.offerDismiss' | t }}
        </button>
      } @else {
        <span data-testid="apply-done">{{
          (done() === 1 ? 'rules.appliedOne' : 'rules.appliedMany') | t: { count: done()! }
        }}</span>
        <button type="button" class="ghost" data-testid="apply-dismiss" (click)="dismissed.emit()">
          {{ 'rules.applyClose' | t }}
        </button>
      }
    </div>
  `,
})
export class RuleApplyBanner {
  constructor() {
    focusSheetOnPhone();
  }

  /** Stored transactions the rule would change. */
  readonly count = input.required<number>();
  /** How many changed; `null` before the button was used. */
  readonly done = input<number | null>(null);
  readonly apply = output<void>();
  readonly dismissed = output<void>();

  /** On the phone the host is the backdrop; a tap on it dismisses. Inline on desktop it has no box. */
  protected onBackdrop(event: Event): void {
    if (event.target === event.currentTarget) this.dismissed.emit();
  }
}

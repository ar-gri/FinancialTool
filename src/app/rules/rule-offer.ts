import { Component, input, linkedSignal, output } from '@angular/core';
import { focusSheetOnPhone } from './sheet-focus';
import { TPipe } from '../i18n/t.pipe';
import { RuleOffer } from '../import/rules';

/**
 * Asks whether to create a rule, or change the one that matched, after a category was picked.
 * A new rule's text is editable, so the user can cut the payee down to its recognisable part.
 */
@Component({
  selector: 'app-rule-offer',
  imports: [TPipe],
  styleUrl: './rule-offer.css',
  host: {
    '(click)': 'onBackdrop($event)',
    '(document:keydown.escape)': 'dismissed.emit()',
  },
  template: `
    <div class="offer" data-testid="rule-offer" role="dialog" aria-modal="false">
      @if (offer().ruleId) {
        <span>{{ 'rules.offerChange' | t: { text: offer().text, category: categoryName() } }}</span>
      } @else {
        <label class="lead" for="offer-text">
          {{ 'rules.offerCreate' | t: { category: categoryName() } }}
        </label>
        <input
          id="offer-text"
          class="text"
          type="text"
          data-testid="offer-text"
          [value]="text()"
          (input)="text.set($any($event.target).value)"
          (keydown.enter)="accept()"
        />
      }
      <button
        type="button"
        class="accept"
        data-testid="offer-accept"
        [disabled]="!text().trim()"
        (click)="accept()"
      >
        {{ (offer().ruleId ? 'rules.offerChangeButton' : 'rules.offerCreateButton') | t }}
      </button>
      <button type="button" class="ghost" data-testid="offer-dismiss" (click)="dismissed.emit()">
        {{ 'rules.offerDismiss' | t }}
      </button>
    </div>
  `,
})
export class RuleOfferBanner {
  constructor() {
    focusSheetOnPhone();
  }

  readonly offer = input.required<RuleOffer>();
  readonly categoryName = input.required<string>();
  /** The text the rule looks for: the user's edit of a new rule's text, else the rule's own. */
  protected readonly text = linkedSignal(() => this.offer().text);
  readonly accepted = output<string>();
  readonly dismissed = output<void>();

  protected accept(): void {
    const text = this.text().trim();
    if (text) this.accepted.emit(text);
  }

  /** On the phone the host is the backdrop; a tap on it dismisses. Inline on desktop it has no box. */
  protected onBackdrop(event: Event): void {
    if (event.target === event.currentTarget) this.dismissed.emit();
  }
}

import { Component, input, output } from '@angular/core';
import { TPipe } from '../i18n/t.pipe';
import { RuleOffer } from '../import/rules';

/** Asks whether to create a rule, or change the one that matched, after a category was picked. */
@Component({
  selector: 'app-rule-offer',
  imports: [TPipe],
  styleUrl: './rule-offer.css',
  template: `
    <div class="offer" data-testid="rule-offer" role="status">
      <span>
        {{
          (offer().ruleId ? 'rules.offerChange' : 'rules.offerCreate')
            | t: { text: offer().text, category: categoryName() }
        }}
      </span>
      <button type="button" class="accept" data-testid="offer-accept" (click)="accepted.emit()">
        {{ (offer().ruleId ? 'rules.offerChangeButton' : 'rules.offerCreateButton') | t }}
      </button>
      <button type="button" class="ghost" data-testid="offer-dismiss" (click)="dismissed.emit()">
        {{ 'rules.offerDismiss' | t }}
      </button>
    </div>
  `,
})
export class RuleOfferBanner {
  readonly offer = input.required<RuleOffer>();
  readonly categoryName = input.required<string>();
  readonly accepted = output<void>();
  readonly dismissed = output<void>();
}

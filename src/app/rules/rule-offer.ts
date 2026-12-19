import { Component, input, linkedSignal, output } from '@angular/core';
import { focusSheetOnPhone } from './sheet-focus';
import { Field } from '../ui/field';
import { TPipe } from '../i18n/t.pipe';
import { Dialog } from '../ui/dialog';
import { RuleOffer } from '../import/rules';
import { Button } from '../ui/button';
import { Notice } from '../ui/notice';

/**
 * Asks whether to create a rule, or change the one that matched, after a category was picked.
 * The rule's text is editable in both cases, so the user can cut a payee down to its recognisable part.
 */
@Component({
  selector: 'app-rule-offer',
  imports: [Field, Button, Dialog, Notice, TPipe],
  styleUrl: './rule-offer.css',
  host: {
    '(document:keydown.escape)': 'dismissed.emit()',
  },
  templateUrl: './rule-offer.html',
})
export class RuleOfferBanner {
  constructor() {
    focusSheetOnPhone();
  }

  readonly offer = input.required<RuleOffer>();
  readonly categoryName = input.required<string>();
  /** The text the rule looks for: the user's edit, else the offer's own. */
  protected readonly text = linkedSignal(() => this.offer().text);
  readonly accepted = output<string>();
  readonly dismissed = output<void>();

  protected accept(): void {
    const text = this.text().trim();
    if (text) this.accepted.emit(text);
  }
}

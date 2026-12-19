import { Component, input, output } from '@angular/core';
import { focusSheetOnPhone } from './sheet-focus';
import { TPipe } from '../i18n/t.pipe';
import { Dialog } from '../ui/dialog';
import { Button } from '../ui/button';
import { Notice } from '../ui/notice';

/**
 * Follows an accepted rule offer: asks whether to move the stored transactions the rule decides
 * to its category. The result is reported by the Undo snackbar.
 */
@Component({
  selector: 'app-rule-apply',
  imports: [Button, Dialog, Notice, TPipe],
  host: {
    '(document:keydown.escape)': 'dismissed.emit()',
  },
  templateUrl: './rule-apply.html',
})
export class RuleApplyBanner {
  constructor() {
    focusSheetOnPhone();
  }

  /** Stored transactions the rule would change. */
  readonly count = input.required<number>();
  readonly apply = output<void>();
  readonly dismissed = output<void>();
}

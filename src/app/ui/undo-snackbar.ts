import { Component, inject } from '@angular/core';
import { TPipe } from '../i18n/t.pipe';
import { Undo } from './undo';

/** The bar with the Undo button, shown for a few seconds after a destructive action. */
@Component({
  selector: 'app-undo-snackbar',
  imports: [TPipe],
  styleUrl: './undo-snackbar.css',
  template: `
    @if (undo.current(); as offer) {
      <div class="snackbar" role="status" data-testid="undo-snackbar">
        <span class="text" data-testid="undo-message">{{ offer.message }}</span>
        <button type="button" class="action" data-testid="undo-action" (click)="undo.run()">
          {{ 'undo.action' | t }}
        </button>
      </div>
    }
  `,
})
export class UndoSnackbar {
  protected readonly undo = inject(Undo);
}

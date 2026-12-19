import { Component, inject } from '@angular/core';
import { TPipe } from '../i18n/t.pipe';
import { Undo } from './undo';
import { Button } from './button';

/** The bar with the Undo button, shown for a few seconds after a destructive action. */
@Component({
  selector: 'app-undo-snackbar',
  imports: [Button, TPipe],
  templateUrl: './undo-snackbar.html',
  styleUrl: './undo-snackbar.css',
})
export class UndoSnackbar {
  protected readonly undo = inject(Undo);
}

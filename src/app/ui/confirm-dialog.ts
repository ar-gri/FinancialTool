import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Button } from './button';
import { Dialog } from './dialog';

let nextId = 0;

/**
 * A yes/no question on top of `app-dialog`: a title, an optional message and two buttons.
 * Escape, a tap on the backdrop and the cancel button all report `cancelled`; the confirm button
 * reports `confirmed`. The owner decides what closes the dialog, as with `app-dialog`.
 * Use `danger` for destructive questions so the confirm button looks the part.
 */
@Component({
  selector: 'app-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog],
  styleUrl: './confirm-dialog.css',
  templateUrl: './confirm-dialog.html',
})
export class ConfirmDialog {
  readonly title = input.required<string>();
  readonly message = input<string | null>(null);
  readonly confirmLabel = input.required<string>();
  readonly cancelLabel = input.required<string>();
  readonly danger = input(false);
  readonly variant = input<'center' | 'sheet' | 'adaptive'>('center');
  readonly testid = input<string | null>(null);
  readonly backdropTestid = input<string | null>(null);
  readonly confirmTestid = input<string | null>(null);
  readonly cancelTestid = input<string | null>(null);

  readonly confirmed = output<void>();
  readonly cancelled = output<void>();

  // Unique per instance so stacked confirm dialogs do not point at each other's text.
  protected readonly titleId = `confirm-title-${nextId}`;
  protected readonly messageId = `confirm-message-${nextId++}`;
}

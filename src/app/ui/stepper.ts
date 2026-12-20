import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Button } from './button';

/**
 * Previous / next controls around projected content (a month picker, a year, a page counter).
 * Without `prevText`/`nextText` the buttons are small arrows; with text they are outlined pills.
 * The host has `display: contents`, so the owner's flex or grid lays out the three parts.
 */
@Component({
  selector: 'app-stepper',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stepper.html',
  styleUrl: './stepper.css',
})
export class Stepper {
  /** Accessible names; needed for the arrow look, where no text is shown. */
  readonly prevLabel = input<string | null>(null);
  readonly nextLabel = input<string | null>(null);
  /** Visible text for the pill look. */
  readonly prevText = input<string | null>(null);
  readonly nextText = input<string | null>(null);
  /** The ends of the range: the button is disabled instead of hidden so the layout stays put. */
  readonly prevDisabled = input(false);
  readonly nextDisabled = input(false);
  readonly prevTestId = input<string | null>(null);
  readonly nextTestId = input<string | null>(null);

  readonly prev = output<void>();
  readonly next = output<void>();
}

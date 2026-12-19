import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * A checkbox with its label. The native `<input type="checkbox">` stays in the light DOM inside a
 * `<label>`, so keyboard and screen reader behaviour is the browser's own, and specs can still
 * query the input by `testId`. The label content is projected: `<app-checkbox>Label</app-checkbox>`.
 * Without projected text, pass `ariaLabel`. Views set the layout through `--choice-gap`,
 * `--choice-min-height`, `--choice-font-size` and `--choice-align`.
 */
@Component({
  selector: 'app-checkbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './checkbox.html',
  styleUrl: './checkbox.css',
})
export class Checkbox {
  readonly checked = input(false);
  readonly disabled = input(false);
  /** Set on the native input, because specs and the e2e hooks look for it there. */
  readonly testId = input<string | null>(null);
  readonly ariaLabel = input<string | null>(null);
  readonly name = input<string | null>(null);
  /** Emits the new checked state after the user changes it. */
  readonly changed = output<boolean>();
}

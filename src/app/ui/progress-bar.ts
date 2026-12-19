import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

export type ProgressTone = 'accent' | 'positive' | 'warning' | 'over';

/**
 * A horizontal progress bar. `value` out of `max` fills the track; the host carries
 * `role="progressbar"` so screen readers announce it. Pass no `label` for a purely decorative bar
 * (another element already says the same thing), which hides it from assistive tech.
 * Views set the height with `--progress-height` and may override the fill colour with
 * `--progress-fill` when it depends on their own state (budget status).
 */
@Component({
  selector: 'app-progress-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './progress-bar.html',
  styleUrl: './progress-bar.css',
  host: {
    '[attr.role]': 'label() ? "progressbar" : null',
    '[attr.aria-hidden]': 'label() ? null : "true"',
    '[attr.aria-label]': 'label() || null',
    '[attr.aria-valuemin]': 'label() ? 0 : null',
    '[attr.aria-valuemax]': 'label() ? max() : null',
    '[attr.aria-valuenow]': 'label() ? value() : null',
    '[attr.data-tone]': 'tone()',
    '[attr.data-bordered]': 'bordered() ? "" : null',
  },
})
export class ProgressBar {
  /** Current amount; `null` means unknown (no `aria-valuenow`, empty bar). */
  readonly value = input<number | null>(0);
  readonly max = input(100);
  /** Accessible name. Leave empty for a decorative bar. */
  readonly label = input('');
  readonly tone = input<ProgressTone>('accent');
  readonly bordered = input(false, { transform: booleanAttribute });
  /** Lets a view's specs find the fill element. */
  readonly fillTestId = input<string | null>(null);

  protected readonly percent = computed(() => {
    const value = this.value();
    const max = this.max();
    if (value === null || max <= 0) {
      return 0;
    }
    return Math.min(100, Math.max(0, (value / max) * 100));
  });
}

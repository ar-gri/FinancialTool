import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ICONS, resolveIcon } from './icons';

/** Decorative line icon sized to the surrounding text. Accepts legacy kanji names too. */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-icon]': 'icon()' },
  template: `<svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    @for (d of paths(); track $index) {
      <path [attr.d]="d" />
    }
  </svg>`,
  styles: `
    :host {
      display: inline-flex;
      width: 1em;
      height: 1em;
      vertical-align: -0.125em;
    }
    svg {
      width: 100%;
      height: 100%;
    }
  `,
})
export class Icon {
  readonly name = input.required<string>();
  protected readonly icon = computed(() => resolveIcon(this.name()));
  protected readonly paths = computed(() => ICONS[this.icon()]);
}

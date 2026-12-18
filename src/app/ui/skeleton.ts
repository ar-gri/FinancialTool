import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type SkeletonKind = 'overview' | 'list' | 'budgets' | 'annual';

/**
 * Grey placeholder cards shown while the stored data loads. The blocks have the height of the real
 * cards, so the content replaces them without moving the page.
 */
@Component({
  selector: 'app-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './skeleton.css',
  host: { role: 'status', '[attr.aria-busy]': 'true', 'data-testid': 'skeleton' },
  template: `
    <span class="visually-hidden">{{ label() }}</span>
    @switch (kind()) {
      @case ('overview') {
        <div class="block hero"></div>
        <div class="block card"></div>
        <div class="block card"></div>
      }
      @case ('list') {
        <div class="block filter"></div>
        @for (n of rows; track n) {
          <div class="block row"></div>
        }
      }
      @case ('budgets') {
        <div class="block summary"></div>
        @for (n of cards; track n) {
          <div class="block card"></div>
        }
      }
      @case ('annual') {
        <div class="block year"></div>
        <div class="block hero"></div>
        @for (n of cards; track n) {
          <div class="block row"></div>
        }
      }
    }
  `,
})
export class Skeleton {
  readonly kind = input.required<SkeletonKind>();
  /** Text for screen readers; the placeholders themselves are silent. */
  readonly label = input('');
  protected readonly rows = [1, 2, 3, 4, 5, 6];
  protected readonly cards = [1, 2, 3];
}

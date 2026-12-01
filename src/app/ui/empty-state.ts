import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

/** A view with nothing to show yet: a short message and one call to action. */
@Component({
  selector: 'app-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  styleUrl: './empty-state.css',
  template: `
    <p class="message">{{ message() }}</p>
    @if (link(); as path) {
      <a class="cta" data-testid="empty-cta" [routerLink]="path">{{ actionLabel() }}</a>
    } @else {
      <button type="button" class="cta" data-testid="empty-cta" (click)="action.emit()">
        {{ actionLabel() }}
      </button>
    }
  `,
})
export class EmptyState {
  readonly message = input.required<string>();
  readonly actionLabel = input.required<string>();
  /** Route to open instead of emitting `action`. */
  readonly link = input<string | null>(null);
  readonly action = output<void>();
}

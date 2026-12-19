import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Mochi, MochiMood } from '../mascot/mochi';

/** A view with nothing to show yet: Mochi in a fitting mood, a short message and one call to action. */
@Component({
  selector: 'app-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Mochi],
  styleUrl: './empty-state.css',
  template: `
    <app-mochi class="mochi" [size]="72" [mood]="mood()" />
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
  readonly mood = input<MochiMood>('happy');
  /** Route to open instead of emitting `action`. */
  readonly link = input<string | null>(null);
  readonly action = output<void>();
}

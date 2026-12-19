import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Store } from '../data/store';
import { Mochi, MochiMood } from '../mascot/mochi';
import { Button } from './button';

/** A view with nothing to show yet: Mochi in a fitting mood, a short message and one call to action. */
@Component({
  selector: 'app-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, RouterLink, Mochi],
  templateUrl: './empty-state.html',
  styleUrl: './empty-state.css',
})
export class EmptyState {
  private readonly store = inject(Store);
  protected readonly equipped = computed(() => this.store.game().equipped);
  readonly message = input.required<string>();
  readonly actionLabel = input.required<string>();
  readonly mood = input<MochiMood>('happy');
  /** Route to open instead of emitting `action`. */
  readonly link = input<string | null>(null);
  readonly action = output<void>();
}

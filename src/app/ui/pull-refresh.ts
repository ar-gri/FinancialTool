import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Store } from '../data/store';
import { Mochi } from '../mascot/mochi';

/** Indicator height in px at which letting go starts a sync. */
export const PULL_THRESHOLD = 64;
/** Largest indicator height in px; the finger can travel further, the indicator stops here. */
export const PULL_MAX = 96;
/** Finger travel in px before a downward drag counts as a pull, so a tap or a scroll start is not one. */
export const PULL_START_DISTANCE = 10;

/** Views whose top edge starts a sync when pulled down. */
export const PULL_PATHS: readonly string[] = ['overview', 'transactions'];

export type PullState = 'idle' | 'pulling' | 'ready' | 'syncing' | 'done';

/** Indicator height for a finger travel of `dy` px: half the travel, so the pull feels heavy. */
export function pullOffset(dy: number): number {
  return Math.min(PULL_MAX, Math.max(0, dy) / 2);
}

/** Whether a drag of (`dx`, `dy`) is a downward pull rather than a horizontal swipe or a scroll. */
export function isPull(dx: number, dy: number): boolean {
  return dy >= PULL_START_DISTANCE && dy > Math.abs(dx) * 1.5;
}

/** Whether a touch on `target` may start a pull: not in a control, a dialog or a scrolled inner scroller. */
export function canStartPull(target: EventTarget | null, boundary: Element): boolean {
  for (let el = target as Element | null; el && el !== boundary; el = el.parentElement) {
    if (el.matches('input, textarea, select, [contenteditable], [role="dialog"], [data-no-swipe]')) {
      return false;
    }
    // An inner scroller that is not at its top owns a downward drag: it scrolls, it never pulls.
    if (el.scrollTop > 0) return false;
  }
  return true;
}

/** The strip between header and content that grows while the user pulls; Mochi waits inside it. */
@Component({
  selector: 'app-pull-refresh',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Mochi],
  styleUrl: './pull-refresh.css',
  template: `
    <div class="strip" role="status" aria-live="polite">
      @if (state() !== 'idle') {
        <app-mochi
          [class.hop]="state() === 'syncing'"
          [size]="40"
          [mood]="'happy'"
          [arms]="state() === 'ready' || state() === 'done' ? 'up' : 'down'"
          [head]="equipped().head"
          [face]="equipped().face"
          [neck]="equipped().neck"
          [body]="equipped().body ?? null"
        />
        <span class="label" data-testid="pull-label">{{ label() }}</span>
        @if (detail()) {
          <span class="detail" data-testid="pull-detail">{{ detail() }}</span>
        }
      }
    </div>
  `,
  host: {
    '[style.height.px]': 'offset()',
    '[class.animated]': '!dragging()',
  },
})
export class PullRefresh {
  private readonly store = inject(Store);
  protected readonly equipped = computed(() => this.store.game().equipped);
  readonly state = input<PullState>('idle');
  readonly offset = input(0);
  readonly dragging = input(false);
  readonly label = input('');
  readonly detail = input('');
}

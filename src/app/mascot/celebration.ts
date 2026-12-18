import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  InjectionToken,
  untracked,
  viewChild,
  ElementRef,
} from '@angular/core';
import { Store } from '../data/store';
import { TextKey } from '../i18n/en';
import { TPipe } from '../i18n/t.pipe';
import { momentHaptic } from '../ui/haptics';
import { CelebrationKind, GameEvents } from './game-events';
import { Mochi } from './mochi';

/** How long a celebration stays before it closes on its own. */
export const CELEBRATION_DURATION_MS = new InjectionToken<number>('CELEBRATION_DURATION_MS', {
  factory: () => 4500,
});

const HEADLINES: Record<CelebrationKind, TextKey> = {
  'boss-defeated': 'celebration.boss',
  'level-up': 'celebration.levelUp',
  quest: 'celebration.quest',
  item: 'celebration.item',
};

/** Colors of the confetti, all from the theme so dark and light both work. */
const CONFETTI_COLORS = [
  '--cat-cherry',
  '--cat-apricot',
  '--cat-matcha',
  '--cat-wisteria',
  '--cat-sky',
  '--cat-lemon',
];

/** Fixed pieces, so the layout is the same on every run. */
const CONFETTI = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: (i % 7) * 0.12,
  duration: 2.2 + (i % 5) * 0.35,
  drift: ((i * 13) % 11) - 5,
  color: `var(${CONFETTI_COLORS[i % CONFETTI_COLORS.length]})`,
}));

/**
 * Full-screen celebration for the big game events. Plays the queued ones one after another;
 * a tap, Escape or a few seconds close the current one.
 */
@Component({
  selector: 'app-celebration',
  imports: [Mochi, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './celebration.css',
  templateUrl: './celebration.html',
  host: { '(document:keydown.escape)': 'close()' },
})
export class CelebrationOverlay {
  protected readonly events = inject(GameEvents);
  private readonly store = inject(Store);
  private readonly durationMs = inject(CELEBRATION_DURATION_MS);
  private timer: ReturnType<typeof setTimeout> | undefined;

  private readonly dismissButton = viewChild<ElementRef<HTMLElement>>('dismiss');
  protected readonly confetti = CONFETTI;
  protected readonly game = this.store.game;

  constructor() {
    effect(() => {
      const current = this.events.celebration();
      untracked(() => {
        clearTimeout(this.timer);
        if (!current) return;
        momentHaptic(current.kind);
        setTimeout(() => this.dismissButton()?.nativeElement.focus());
        this.timer = setTimeout(() => this.close(), this.durationMs);
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected headline(kind: CelebrationKind): TextKey {
    return HEADLINES[kind];
  }

  protected close(): void {
    if (this.events.celebration()) this.events.dismissCelebration();
  }
}

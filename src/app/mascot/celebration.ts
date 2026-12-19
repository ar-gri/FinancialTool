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
import { EquipSlot } from '../data/model';
import { Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { WARDROBE_ITEMS } from '../game/items';
import { TextKey } from '../i18n/en';
import { TPipe } from '../i18n/t.pipe';
import { momentHaptic } from '../ui/haptics';
import { playSound } from '../ui/sounds';
import { CelebrationKind, GameEvents } from './game-events';
import { Mochi } from './mochi';
import { Button } from '../ui/button';

/** How long a celebration stays before it closes on its own. */
export const CELEBRATION_DURATION_MS = new InjectionToken<number>('CELEBRATION_DURATION_MS', {
  factory: () => 4500,
});

const HEADLINES: Record<CelebrationKind, TextKey> = {
  'boss-defeated': 'celebration.boss',
  'boss-escaped': 'celebration.bossEscaped',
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
  imports: [Button, Mochi, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './celebration.css',
  templateUrl: './celebration.html',
  host: { '(document:keydown.escape)': 'close()' },
})
export class CelebrationOverlay {
  protected readonly events = inject(GameEvents);
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  private readonly durationMs = inject(CELEBRATION_DURATION_MS);
  private timer: ReturnType<typeof setTimeout> | undefined;

  private readonly dismissButton = viewChild('dismiss', { read: ElementRef<HTMLElement> });
  protected readonly confetti = CONFETTI;
  protected readonly game = this.store.game;

  constructor() {
    effect(() => {
      const current = this.events.celebration();
      untracked(() => {
        clearTimeout(this.timer);
        if (!current) return;
        momentHaptic(current.kind);
        if (current.kind === 'level-up' || current.kind === 'boss-defeated')
          playSound(current.kind);
        setTimeout(() => this.dismissButton()?.nativeElement.focus());
        // A reveal waits for the user: "Wear now" must not vanish while they look at the item.
        if (!this.canWear(current.rewardItem))
          this.timer = setTimeout(() => this.close(), this.durationMs);
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected headline(kind: CelebrationKind): TextKey {
    return HEADLINES[kind];
  }

  /** The reward item when it goes into `slot`, so Mochi shows it on; otherwise null. */
  protected worn(itemId: string | undefined, slot: EquipSlot): string | null {
    return WARDROBE_ITEMS.find((i) => i.id === itemId && i.slot === slot)?.id ?? null;
  }

  protected rewardLabel(itemId: string): string {
    const known = WARDROBE_ITEMS.some((i) => i.id === itemId);
    const item = known ? this.i18n.t(`item.${itemId}.name` as TextKey) : itemId;
    return this.i18n.t('celebration.rewardLabel', { item });
  }

  /** Puts the revealed item on Mochi, clears its "new" dot and closes the celebration. */
  protected wearNow(itemId: string): void {
    this.store.wearItem(itemId);
    this.store.markItemsSeen([itemId]);
    this.close();
  }

  /** Whether the reward is owned and not worn yet, so "Wear now" makes sense. */
  protected canWear(itemId: string | undefined): boolean {
    const item = WARDROBE_ITEMS.find((i) => i.id === itemId);
    const game = this.game();
    return !!item && game.ownedItems.includes(item.id) && game.equipped[item.slot] !== item.id;
  }

  protected close(): void {
    if (this.events.celebration()) this.events.dismissCelebration();
  }
}

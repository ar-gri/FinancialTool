import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { I18n } from '../i18n/i18n';
import { CHEER_DURATION_MS, GameEvents } from '../mascot/game-events';
import { cheerMessage } from '../mascot/mochi-message';

/** How long a toast stays, shorter than the desktop bubble because it covers content. */
const TOAST_MS = 2800;

/**
 * Confirms game events (entry saved, XP, level-up) on the phone, where the sidebar mascot and its
 * bubble are hidden. On the desktop the bubble does this job, so the toast is not displayed there.
 */
@Component({
  selector: 'app-toast',
  styleUrl: './toast.css',
  template: `
    @if (text(); as message) {
      <div class="toast" role="status" data-testid="toast">
        <span class="spark" aria-hidden="true">✦</span>
        <span>{{ message }}</span>
      </div>
    }
  `,
})
export class Toast {
  private readonly events = inject(GameEvents);
  private readonly i18n = inject(I18n);
  private readonly cheerMs = inject(CHEER_DURATION_MS);
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly text = signal('');

  constructor() {
    effect(() => {
      const event = this.events.latest();
      if (!event) return;
      this.text.set(cheerMessage(event, (key, params) => this.i18n.t(key, params)).text);
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.text.set(''), Math.min(TOAST_MS, this.cheerMs));
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }
}

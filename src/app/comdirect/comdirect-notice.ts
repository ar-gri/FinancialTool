import { Component, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '../i18n/t.pipe';
import { ComdirectSync } from './comdirect-sync';

/**
 * Tells the user on every screen that the automatic comdirect update stopped and a new TAN
 * sign-in is needed, as a centered dialog. It can be dismissed or followed to the comdirect page;
 * it shows again the next time the connection is lost.
 */
@Component({
  imports: [RouterLink, TPipe],
  selector: 'app-comdirect-notice',
  styleUrl: './comdirect-notice.css',
  template: `
    @if (sync.needsSignIn() && !dismissed()) {
      <div class="backdrop" (click)="dismiss()" (keydown.escape)="dismiss()">
        <div
          class="panel"
          role="alertdialog"
          aria-modal="true"
          data-testid="comdirect-notice"
          (click)="$event.stopPropagation()"
        >
          <p class="text">
            {{ (sync.needsUnlock() ? 'comdirect.noticeLocked' : 'comdirect.notice') | t }}
          </p>
          <div class="actions">
            <button
              type="button"
              class="dismiss"
              data-testid="comdirect-notice-dismiss"
              (click)="dismiss()"
            >
              {{ 'comdirect.noticeDismiss' | t }}
            </button>
            <a
              class="action"
              routerLink="/comdirect"
              data-testid="comdirect-notice-action"
              (click)="dismiss()"
              >{{
                (sync.needsUnlock() ? 'comdirect.noticeUnlockAction' : 'comdirect.noticeAction') | t
              }}</a
            >
          </div>
        </div>
      </div>
    }
  `,
})
export class ComdirectNotice {
  protected readonly sync = inject(ComdirectSync);
  protected readonly dismissed = signal(false);

  constructor() {
    // Re-arm once the connection works again, so a later loss shows the dialog again.
    effect(() => {
      if (!this.sync.needsSignIn()) this.dismissed.set(false);
    });
  }

  protected dismiss(): void {
    this.dismissed.set(true);
  }
}

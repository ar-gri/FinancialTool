import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '../i18n/t.pipe';
import { ComdirectSync } from './comdirect-sync';

/**
 * Tells the user on every screen that the automatic comdirect update stopped and a new TAN
 * sign-in is needed. It disappears once the sign-in succeeds; it is not dismissible, because the
 * update stays paused until the user acts.
 */
@Component({
  imports: [RouterLink, TPipe],
  selector: 'app-comdirect-notice',
  styleUrl: './comdirect-notice.css',
  template: `
    @if (sync.needsSignIn()) {
      <div class="notice" role="alert" data-testid="comdirect-notice">
        <span class="text">{{
          (sync.needsUnlock() ? 'comdirect.noticeLocked' : 'comdirect.notice') | t
        }}</span>
        <a class="action" routerLink="/comdirect" data-testid="comdirect-notice-action">{{
          (sync.needsUnlock() ? 'comdirect.noticeUnlockAction' : 'comdirect.noticeAction') | t
        }}</a>
      </div>
    }
  `,
})
export class ComdirectNotice {
  protected readonly sync = inject(ComdirectSync);
}

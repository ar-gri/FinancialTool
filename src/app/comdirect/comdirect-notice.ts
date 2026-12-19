import { Component, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '../i18n/t.pipe';
import { Dialog } from '../ui/dialog';
import { ComdirectSync } from './comdirect-sync';
import { Button } from '../ui/button';
import { Notice } from '../ui/notice';

/**
 * Tells the user on every screen that the automatic comdirect update stopped and a new TAN
 * sign-in is needed, as a centered dialog. It can be dismissed or followed to the comdirect page;
 * it shows again the next time the connection is lost.
 */
@Component({
  imports: [Button, Dialog, Notice, RouterLink, TPipe],
  selector: 'app-comdirect-notice',
  templateUrl: './comdirect-notice.html',
  styleUrl: './comdirect-notice.css',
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

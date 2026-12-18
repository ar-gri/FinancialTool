import { DOCUMENT, Location } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { BACK_BUTTON } from './back-button';

/** A second back press within this time on the home tab leaves the app. */
export const EXIT_WINDOW_MS = 2000;

/** Open layers that sit above the view. The lock screen is not one: back must not unlock. */
const LAYER = '[role="dialog"]:not([data-testid="lock-screen"]), [data-testid="onboarding-guide"]';
const HOME = '/overview';

/**
 * What the Android back button does, from the top down: close the topmost layer (More sheet,
 * then any dialog, picker or the guide), go back a view, and on the home tab ask for a second
 * press within `EXIT_WINDOW_MS` before leaving the app.
 */
@Injectable({ providedIn: 'root' })
export class BackNavigation {
  private readonly button = inject(BACK_BUTTON);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly doc = inject(DOCUMENT);
  private sheet: { isOpen: () => boolean; close: () => void } | null = null;
  private hintTimer: ReturnType<typeof setTimeout> | undefined;
  private views = 0;

  /** Whether the "press back again to exit" hint is showing. */
  readonly exitHint = signal(false);

  constructor() {
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) this.views++;
    });
    this.button?.onPressed(() => this.pressed());
  }

  /** The shell registers the More sheet, the one layer that is not found in the DOM. */
  registerSheet(isOpen: () => boolean, close: () => void): void {
    this.sheet = { isOpen, close };
  }

  pressed(): void {
    if (this.sheet?.isOpen()) {
      this.sheet.close();
    } else if (this.closeLayer()) {
      // Closed by the layer's own Escape handling.
    } else if (!this.router.url.startsWith(HOME)) {
      if (this.views > 1) this.location.back();
      else void this.router.navigateByUrl(HOME);
    } else if (this.exitHint()) {
      clearTimeout(this.hintTimer);
      this.exitHint.set(false);
      this.button?.exitApp();
    } else {
      this.exitHint.set(true);
      this.hintTimer = setTimeout(() => this.exitHint.set(false), EXIT_WINDOW_MS);
    }
  }

  /** Sends Escape to the topmost dialog or picker, as every layer already closes on it. */
  private closeLayer(): boolean {
    const layers = this.doc.querySelectorAll(LAYER);
    const top = layers.item(layers.length - 1) as HTMLElement | null;
    if (!top) return false;
    const target = top.contains(this.doc.activeElement) ? this.doc.activeElement! : top;
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return true;
  }
}

import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { ThemePreference } from './data/model';
import { Store } from './data/store';

const ORDER: ThemePreference[] = ['system', 'light', 'dark'];

/** Applies the saved theme preference as `data-theme` on `<html>`; `system` follows the OS. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly store = inject(Store);
  private readonly root = inject(DOCUMENT).documentElement;
  // matchMedia is missing in some test environments; treat that as a light OS.
  private readonly query = window.matchMedia?.('(prefers-color-scheme: dark)');
  private readonly osDark = signal(this.query?.matches ?? false);

  readonly preference = computed<ThemePreference>(() => this.store.settings().theme ?? 'system');
  readonly resolved = computed<'light' | 'dark'>(() => {
    const preference = this.preference();
    return preference === 'system' ? (this.osDark() ? 'dark' : 'light') : preference;
  });

  constructor() {
    this.query?.addEventListener('change', (event) => this.osDark.set(event.matches));
    effect(() => {
      this.root.dataset['theme'] = this.resolved();
    });
  }

  /** Moves to the next preference: system, light, dark, then system again. */
  cycle(): void {
    const next = ORDER[(ORDER.indexOf(this.preference()) + 1) % ORDER.length];
    this.store.update((data) => ({ ...data, settings: { ...data.settings, theme: next } }));
  }
}

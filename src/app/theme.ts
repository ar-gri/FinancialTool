import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { ThemePreference } from './data/model';
import { Store } from './data/store';
import { SYSTEM_BARS } from './platform/system-bars';

/** Browser chrome color per theme; keep in sync with `--color-bg` in styles.css. */
const THEME_COLOR = { light: '#fff3f6', dark: '#2b1b25' };
const ORDER: ThemePreference[] = ['system', 'light', 'dark'];

/** Applies the saved theme preference as `data-theme` on `<html>`; `system` follows the OS. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly store = inject(Store);
  private readonly document = inject(DOCUMENT);
  private readonly root = this.document.documentElement;
  private readonly systemBars = inject(SYSTEM_BARS);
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
      const theme = this.resolved();
      this.root.dataset['theme'] = theme;
      this.setThemeColor(THEME_COLOR[theme]);
      this.systemBars?.setTheme(theme).catch(() => {});
    });
  }

  private setThemeColor(color: string): void {
    let meta = this.document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = this.document.createElement('meta');
      meta.name = 'theme-color';
      this.document.head.appendChild(meta);
    }
    meta.content = color;
  }

  /** Moves to the next preference: system, light, dark, then system again. */
  cycle(): void {
    const next = ORDER[(ORDER.indexOf(this.preference()) + 1) % ORDER.length];
    this.store.update((data) => ({ ...data, settings: { ...data.settings, theme: next } }));
  }
}

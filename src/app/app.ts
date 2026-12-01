import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { NAV_ENTRIES } from './nav';
import { Language } from './data/model';
import { monthKeyOf, parseMonthKey } from './data/month';
import { Store } from './data/store';
import { I18n } from './i18n/i18n';
import { TPipe } from './i18n/t.pipe';
import { Game } from './game/game';
import { HeaderEvents } from './header-events';
import { ThemeService } from './theme';
import { CHEER_DURATION_MS, GameEvents } from './mascot/game-events';
import { Mochi } from './mascot/mochi';
import { cheerMessage, mochiMessage, MochiMessage } from './mascot/mochi-message';
import { Onboarding } from './onboarding/onboarding';
import { OnboardingGuide } from './onboarding/onboarding-guide';
import { AddExpenseDialog } from './transactions/add-expense-dialog';

@Component({
  imports: [
    AddExpenseDialog,
    Mochi,
    OnboardingGuide,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    TPipe,
  ],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly navEntries = NAV_ENTRIES;
  protected readonly theme = inject(ThemeService);
  protected readonly i18n = inject(I18n);
  protected readonly languages: readonly Language[] = ['en', 'de'];
  protected readonly themeLabel = computed(() => this.i18n.t(`theme.${this.theme.preference()}`));
  protected readonly onboarding = inject(Onboarding);
  protected readonly themeIcon = computed(
    () => ({ system: '自', light: '日', dark: '月' })[this.theme.preference()],
  );

  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  private readonly entry = computed(() => {
    const path = this.router.parseUrl(this.url()).root.children['primary']?.segments[0]?.path;
    return NAV_ENTRIES.find((entry) => entry.path === path);
  });

  protected readonly viewTitle = computed(() => {
    const title = this.entry()?.title;
    return title ? this.i18n.t(title) : '';
  });
  protected readonly showMonthSwitcher = computed(() => this.entry()?.usesMonth ?? false);

  protected readonly store = inject(Store);
  /** Injected so its effect keeps streak, quests and badges current. */
  protected readonly game = inject(Game);
  protected readonly headerEvents = inject(HeaderEvents);
  protected readonly monthLabel = computed(() => {
    const { year, month } = parseMonthKey(this.store.selectedMonth());
    return this.i18n.formatMonthYear(year, month);
  });

  protected readonly isCurrentMonth = computed(
    () => this.store.selectedMonth() === monthKeyOf(new Date()),
  );

  protected showCurrentMonth(): void {
    this.store.selectMonth(monthKeyOf(new Date()));
  }

  private readonly gameEvents = inject(GameEvents);
  private readonly cheerMs = inject(CHEER_DURATION_MS);
  private readonly cheer = signal<MochiMessage | null>(null);
  private cheerTimer: ReturnType<typeof setTimeout> | undefined;

  /** The cheer after a game event while it lasts, otherwise the message of the current view. */
  protected readonly bubble = computed<MochiMessage>(
    () =>
      this.cheer() ??
      mochiMessage(
        this.entry()?.path,
        this.store.data(),
        this.store.selectedMonth(),
        new Date(),
        (key, params) => this.i18n.t(key, params),
      ),
  );
  protected selectLanguage(event: Event): void {
    this.i18n.setLanguage((event.target as HTMLSelectElement).value as Language);
  }

  protected readonly cheering = computed(() => this.cheer() !== null);
  protected readonly equipped = computed(() => this.store.game().equipped);

  constructor() {
    effect(() => {
      const event = this.gameEvents.latest();
      if (!event) return;
      clearTimeout(this.cheerTimer);
      this.cheer.set(cheerMessage(event, (key, params) => this.i18n.t(key, params)));
      this.cheerTimer = setTimeout(() => this.cheer.set(null), this.cheerMs);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.cheerTimer));
  }
}

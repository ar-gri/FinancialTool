import { Injectable, computed, inject, signal } from '@angular/core';
import { Store } from '../data/store';

/** Whether the first-run guide is open: until first dismissed, and whenever reopened from the sidebar. */
@Injectable({ providedIn: 'root' })
export class Onboarding {
  private readonly store = inject(Store);
  private readonly reopened = signal(false);

  readonly visible = computed(
    () =>
      this.reopened() ||
      (!this.store.loading() && !(this.store.settings().onboardingDismissed ?? false)),
  );

  open(): void {
    this.reopened.set(true);
  }

  dismiss(): void {
    this.reopened.set(false);
    if (this.store.settings().onboardingDismissed) return;
    this.store.update((d) => ({ ...d, settings: { ...d.settings, onboardingDismissed: true } }));
  }
}

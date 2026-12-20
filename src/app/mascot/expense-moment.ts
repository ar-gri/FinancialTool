import { Component, DestroyRef, effect, inject, untracked } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { GameEvents } from './game-events';

/** Total length of the moment; keep under one second so frequent use never feels slow. */
export const MOMENT_MS = 800;

/**
 * The small reward after saving an expense: the budget bar of the category pulses, unless the user prefers
 * reduced motion. Any navigation ends the moment early.
 */
@Component({
  selector: 'app-expense-moment',
  templateUrl: './expense-moment.html',
})
export class ExpenseMoment {
  private readonly gameEvents = inject(GameEvents);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pulsed: Element[] = [];

  constructor() {
    const router = inject(Router);
    effect(() => {
      const event = this.gameEvents.latest();
      if (event?.kind !== 'expense-added') return;
      untracked(() => this.play(event.categoryId));
    });
    const sub = router.events.subscribe((e) => {
      if (e instanceof NavigationStart) this.stop();
    });
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      this.stop();
    });
  }

  private play(categoryId: string | undefined): void {
    this.stop();
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    if (!reduce) {
      const selector = categoryId
        ? `.bar[data-category="${CSS.escape(categoryId)}"], .bar[data-category="total"]`
        : '.bar[data-category="total"]';
      this.pulsed = [...document.querySelectorAll(selector)];
      for (const el of this.pulsed) el.classList.add('moment-pulse');
    }
    this.timer = setTimeout(() => this.stop(), MOMENT_MS);
  }

  private stop(): void {
    clearTimeout(this.timer);
    for (const el of this.pulsed) el.classList.remove('moment-pulse');
    this.pulsed = [];
  }
}

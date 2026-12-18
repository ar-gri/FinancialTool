import { Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { GameEvents } from './game-events';

/** Total length of the moment; keep under one second so frequent use never feels slow. */
export const MOMENT_MS = 800;

interface Float {
  text: string;
  left: number;
  top: number;
}

/**
 * The small reward after saving an expense: `+N XP` floats up from the add button and the budget
 * bar of the category pulses. With reduced motion the label just appears and disappears, so the
 * information stays. Any navigation ends the moment early.
 */
@Component({
  selector: 'app-expense-moment',
  styleUrl: './expense-moment.css',
  template: `
    @if (float(); as f) {
      <span
        class="xp-float"
        data-testid="xp-float"
        aria-hidden="true"
        [style.left.px]="f.left"
        [style.top.px]="f.top"
        >{{ f.text }}</span
      >
    }
  `,
})
export class ExpenseMoment {
  private readonly gameEvents = inject(GameEvents);
  protected readonly float = signal<Float | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pulsed: Element[] = [];

  constructor() {
    const router = inject(Router);
    effect(() => {
      const event = this.gameEvents.latest();
      if (event?.kind !== 'expense-added') return;
      untracked(() => this.play(event.xp ?? 0, event.categoryId));
    });
    const sub = router.events.subscribe((e) => {
      if (e instanceof NavigationStart) this.stop();
    });
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      this.stop();
    });
  }

  private play(xp: number, categoryId: string | undefined): void {
    this.stop();
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    if (xp > 0) {
      const button = [
        ...document.querySelectorAll(
          '[data-testid="add-expense"], [data-testid="tab-add-expense"]',
        ),
      ]
        .map((el) => el.getBoundingClientRect())
        .find((r) => r.width > 0);
      if (button) {
        this.float.set({
          text: `+${xp} XP`,
          left: button.left + button.width / 2,
          top: button.top,
        });
      }
    }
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
    this.float.set(null);
    for (const el of this.pulsed) el.classList.remove('moment-pulse');
    this.pulsed = [];
  }
}

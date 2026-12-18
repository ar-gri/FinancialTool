import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Cents } from '../data/model';
import { Fractions, MoneyPipe } from '../data/money.pipe';

/** How long a value counts from the old to the new number. */
export const COUNT_MS = 400;

type Flash = 'better' | 'worse' | null;

/**
 * A money value that counts to its new number and flashes green (better) or red (worse).
 * Use on a `<b>`: `<b appAnimatedMoney [cents]="x()" better="down">`. Digits are tabular so
 * they do not wiggle. The first value shows at once, and so does every change under reduced motion.
 */
@Component({
  selector: '[appAnimatedMoney]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './animated-money.css',
  host: {
    '[class.flash-better]': "flash() === 'better'",
    '[class.flash-worse]': "flash() === 'worse'",
  },
  template: `{{ text() }}`,
})
export class AnimatedMoney {
  /** The value to show (what the number reads). */
  readonly cents = input.required<Cents>();
  readonly fractions = input<Fractions>('auto');
  /** Which way is good: `up` for balance, `down` for spending. */
  readonly better = input<'up' | 'down'>('down');
  /** The signed value that decides better or worse, when `cents` shows its absolute value. */
  readonly signed = input<Cents | null>(null);

  protected readonly shown = signal<Cents | null>(null);
  protected readonly flash = signal<Flash>(null);
  private readonly pipe = new MoneyPipe();
  private lastSigned: Cents | null = null;
  private frame = 0;
  private flashTimer: ReturnType<typeof setTimeout> | undefined;

  protected text(): string {
    return this.pipe.transform(Math.round(this.shown() ?? this.cents()), this.fractions());
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      clearTimeout(this.flashTimer);
    });
    effect(() => {
      const target = this.cents();
      const signed = this.signed() ?? target;
      untracked(() => this.moveTo(target, signed));
    });
  }

  private moveTo(target: Cents, signed: Cents): void {
    const from = this.shown();
    const previousSigned = this.lastSigned;
    this.lastSigned = signed;
    this.stop();
    if (from === null || previousSigned === null || from === target) {
      this.shown.set(target);
      return;
    }
    if (previousSigned !== signed) {
      const up = signed > previousSigned;
      this.flash.set(up === (this.better() === 'up') ? 'better' : 'worse');
      clearTimeout(this.flashTimer);
      this.flashTimer = setTimeout(() => this.flash.set(null), COUNT_MS + 600);
    }
    if (reducedMotion()) {
      this.shown.set(target);
      return;
    }
    const start = performance.now();
    const step = (now: number): void => {
      const t = Math.min(1, (now - start) / COUNT_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      this.shown.set(t >= 1 ? target : from + (target - from) * eased);
      this.frame = t >= 1 ? 0 : requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  private stop(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
}

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
}

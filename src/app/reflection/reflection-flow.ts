import { Injectable, computed, inject, signal } from '@angular/core';
import { MonthKey, Reflection } from '../data/model';
import { isoDay } from '../game/days';
import { Store } from '../data/store';
import { hasActivity, previousMonth } from './reflection-prefill';

/**
 * Whether the month-end reflection is open. It opens by itself on the first app open of a new
 * month, for the month just ended, until the user finishes or skips it; "Later" only hides it
 * until the next app start. The More menu can open it for the last month at any time.
 */
@Injectable({ providedIn: 'root' })
export class ReflectionFlow {
  private readonly store = inject(Store);
  private readonly manualOpen = signal(false);
  /** The month the user chose "Later" for; kept in memory only, so the next app start asks again. */
  private readonly laterMonth = signal<MonthKey | null>(null);
  // Fixed at app start: a session that runs past midnight asks at the next start.
  private readonly today = new Date();

  /** The month just ended, which the reflection looks back on. */
  readonly month: MonthKey = previousMonth(this.today);

  /** The reflection already stored for `month`, which a manual reopen shows again. */
  readonly existing = computed(() => this.store.reflections().find((r) => r.id === this.month));

  /** True when the reflection should open by itself. */
  private readonly due = computed(
    () =>
      !this.store.loading() &&
      this.existing() === undefined &&
      this.laterMonth() !== this.month &&
      hasActivity(this.store.transactions(), this.store.deposits(), this.month),
  );

  readonly visible = computed(() => this.manualOpen() || this.due());

  open(): void {
    this.manualOpen.set(true);
  }

  later(): void {
    this.laterMonth.set(this.month);
    this.manualOpen.set(false);
  }

  skip(): void {
    this.store.skipReflection(this.month);
    this.manualOpen.set(false);
  }

  finish(answers: Omit<Reflection, 'id' | 'status' | 'updatedAt'>): void {
    this.store.saveReflection({
      ...answers,
      id: this.month,
      status: 'done',
      updatedAt: isoDay(new Date()),
    });
    this.manualOpen.set(false);
  }
}

import { Injectable, computed, inject, signal } from '@angular/core';
import { MonthKey, Reflection } from '../data/model';
import { isoDay } from '../game/days';
import { monthKeyOf } from '../data/month';
import { Store } from '../data/store';
import { SyncService } from '../sync/sync-service';
import { hasActivity, previousMonth } from './reflection-prefill';

/**
 * Whether the month-end reflection is open. It opens by itself on the first app open of a new
 * month, for the month just ended, until the user finishes or skips it; "Later" only hides it
 * until the next app start. The More menu can open it for the last month at any time.
 */
@Injectable({ providedIn: 'root' })
export class ReflectionFlow {
  private readonly store = inject(Store);
  private readonly sync = inject(SyncService);
  private readonly manualOpen = signal(false);
  /** The month the user chose "Later" for; kept in memory only, so the next app start asks again. */
  private readonly laterMonth = signal<MonthKey | null>(null);
  // Fixed at app start: a session that runs past midnight asks at the next start.
  private readonly today = new Date();

  /** The month just ended, which the reflection looks back on. */
  readonly month: MonthKey = previousMonth(this.today);

  /** The month the app is in now, which the goal of the reflection applies to. */
  readonly currentMonth: MonthKey = monthKeyOf(this.today);

  /** The reflection already stored for `month`, which a manual reopen shows again. */
  readonly existing = computed(() => this.store.reflections().find((r) => r.id === this.month));

  /** The goal from the finished reflection of the month just ended; `null` when there is none. */
  readonly nextGoal = computed(() => {
    const reflection = this.existing();
    return reflection?.status === 'done' ? (reflection.nextGoal ?? null) : null;
  });

  /**
   * True when the reflection should open by itself. It waits for the startup sync, because another
   * device may already have done this month; a failed sync does not block it.
   */
  private readonly due = computed(
    () =>
      !this.store.loading() &&
      this.sync.startupDone() &&
      this.existing() === undefined &&
      this.laterMonth() !== this.month &&
      hasActivity(this.store.transactions(), this.store.deposits(), this.month),
  );

  /** The finished reflections, the newest month first; skipped months have nothing to show. */
  readonly history = computed(() =>
    this.store
      .reflections()
      .filter((r) => r.status === 'done')
      .sort((a, b) => b.id.localeCompare(a.id)),
  );

  readonly historyOpen = signal(false);

  /** Gold paid by the reflection just finished; set while the finish screen shows, 0 on a repeat. */
  readonly reward = signal<number | null>(null);

  readonly visible = computed(() => this.manualOpen() || this.due() || this.reward() !== null);

  open(): void {
    this.manualOpen.set(true);
  }

  openHistory(): void {
    this.historyOpen.set(true);
  }

  closeHistory(): void {
    this.historyOpen.set(false);
  }

  later(): void {
    this.laterMonth.set(this.month);
    this.manualOpen.set(false);
    this.reward.set(null);
  }

  /** Skipping never replaces finished answers, which the More menu can reopen. */
  skip(): void {
    if (this.existing()?.status === 'done') return;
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
    // Only a finished reflection pays; skipping goes through `skip()` and never gets here.
    this.reward.set(this.store.payReflectionGold(this.month));
    this.manualOpen.set(false);
  }

  /** Closes the finish screen. */
  close(): void {
    this.reward.set(null);
  }
}

import { Component, computed, inject, signal } from '@angular/core';
import { TPipe } from '../i18n/t.pipe';
import { Store } from '../data/store';
import { badgeStatuses } from '../game/badges';
import { Game } from '../game/game';
import { closestToDone, questSections, questStatuses } from '../game/quests';
import { keptDays, weekIndicator } from '../game/streak';
import { levelProgress } from '../game/xp';
import { EmptyState } from '../ui/empty-state';
import { ProgressBar } from '../ui/progress-bar';
import { Card } from '../ui/card';
import { HeaderEvents } from '../header-events';
import { Icon } from '../ui/icon';
import { Button } from '../ui/button';

const SEEN_KEY = 'quests.stamped';

function readSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

function writeSeen(ids: Set<string>): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...ids]));
  } catch {
    // storage unavailable: the stamp may replay, which is harmless
  }
}

@Component({
  selector: 'app-quests-view',
  imports: [Card, Button, Icon, EmptyState, ProgressBar, TPipe],
  styleUrl: './quests-view.css',
  templateUrl: './quests-view.html',
})
export class QuestsView {
  private readonly store = inject(Store);
  protected readonly headerEvents = inject(HeaderEvents);
  protected readonly hasTransactions = computed(() => this.store.transactions().length > 0);
  private readonly clock = inject(Game);

  protected readonly game = this.store.game;
  protected readonly level = computed(() => levelProgress(this.game().xp));
  protected readonly week = computed(() =>
    weekIndicator(keptDays(this.store.data(), this.clock.today()), this.clock.today()),
  );
  protected readonly quests = computed(() =>
    questStatuses(this.store.data(), this.clock.today()).map((q) => ({
      ...q,
      percent: Math.floor((q.current / q.target) * 100),
    })),
  );
  protected readonly sections = computed(() => questSections(this.quests()));
  protected readonly closest = computed(() => closestToDone(this.quests()));
  /** Quests that turned done since the last visit; they get the stamp animation once. */
  protected readonly stamped = new Set<string>();
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly badges = computed(() => badgeStatuses(this.store.data(), this.clock.today()));

  constructor() {
    const seen = readSeen();
    const done = this.quests()
      .filter((q) => q.done)
      .map((q) => q.id);
    for (const id of done) if (!seen.has(id)) this.stamped.add(id);
    if (this.stamped.size > 0) writeSeen(new Set([...seen, ...done]));
  }

  protected toggle(period: string): void {
    this.expanded.update((s) => {
      const next = new Set(s);
      if (!next.delete(period)) next.add(period);
      return next;
    });
  }
}

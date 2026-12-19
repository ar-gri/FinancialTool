import { Injectable, signal } from '@angular/core';

/** Which collapsible Home blocks are open. Lives in a root service, so it survives leaving Home but resets with the app session. */
@Injectable({ providedIn: 'root' })
export class HomeSections {
  readonly forecastOpen = signal(false);
  /** Ids of the pocket money people whose details are open; each person opens on their own. */
  private readonly pocketOpenIds = signal<ReadonlySet<string>>(new Set());

  isPocketOpen(id: string): boolean {
    return this.pocketOpenIds().has(id);
  }

  togglePocket(id: string): void {
    this.pocketOpenIds.update((open) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}

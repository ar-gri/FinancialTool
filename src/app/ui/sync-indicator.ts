import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ComdirectSync } from '../comdirect/comdirect-sync';
import { TPipe } from '../i18n/t.pipe';
import { SyncService } from '../sync/sync-service';

/** How long the "Synced" confirmation stays after a sync ends. */
const DONE_MS = 2000;

/** A spinner with "Syncing" at the top of the app while a sync runs, then a short "Synced". */
@Component({
  imports: [TPipe],
  selector: 'app-sync-indicator',
  styleUrl: './sync-indicator.css',
  template: `
    <div role="status">
      @if (active()) {
        <div class="indicator" data-testid="sync-indicator">
          <span class="spinner" aria-hidden="true"></span>
          <span>{{ 'sync.indicator' | t }}</span>
        </div>
      } @else if (done()) {
        <div class="indicator" data-testid="sync-done">
          <span aria-hidden="true">✓</span>
          <span>{{ 'sync.done' | t }}</span>
        </div>
      }
    </div>
  `,
})
export class SyncIndicator {
  private readonly comdirect = inject(ComdirectSync);
  private readonly drive = inject(SyncService);
  protected readonly active = computed(() => this.comdirect.syncing() || this.drive.syncing());
  protected readonly done = signal(false);

  constructor() {
    let was = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const now = this.active();
      untracked(() => {
        if (now) {
          clearTimeout(timer);
          this.done.set(false);
        } else if (was) {
          this.done.set(true);
          timer = setTimeout(() => this.done.set(false), DONE_MS);
        }
        was = now;
      });
    });
  }
}

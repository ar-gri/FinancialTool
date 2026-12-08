import { Component, computed, inject } from '@angular/core';
import { ComdirectSync } from '../comdirect/comdirect-sync';
import { TPipe } from '../i18n/t.pipe';
import { SyncService } from '../sync/sync-service';

/** A spinner with "Syncing" at the top of the app while the comdirect or Google Drive sync runs. */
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
      }
    </div>
  `,
})
export class SyncIndicator {
  private readonly comdirect = inject(ComdirectSync);
  private readonly drive = inject(SyncService);
  protected readonly active = computed(() => this.comdirect.syncing() || this.drive.syncing());
}

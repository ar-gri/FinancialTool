import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { ComdirectSync } from '../comdirect/comdirect-sync';
import { SyncService } from '../sync/sync-service';
import { STORAGE } from './storage';
import { resetData, Store } from './store';

export interface ResetOptions {
  /** Keep the monthly budget and the categories with their limits; everything else goes. */
  keepBudgets: boolean;
}

/**
 * Deletes all stored data and returns the running app to its first-start state, without
 * reloading the window. Saving is paused first so that a change made meanwhile (a sync
 * finishing, for example) cannot write the old data back. On failure saving resumes and the
 * error reaches the caller.
 */
@Injectable({ providedIn: 'root' })
export class AppReset {
  private readonly storage = inject(STORAGE);
  private readonly store = inject(Store);
  private readonly sync = inject(ComdirectSync);
  private readonly syncService = inject(SyncService);
  private readonly router = inject(Router);

  async run(options: ResetOptions = { keepBudgets: false }): Promise<void> {
    const next = resetData(this.store.data(), options.keepBudgets);
    this.store.pauseSaving();
    try {
      await this.storage.reset?.();
    } catch (err) {
      this.store.resumeSaving();
      throw err;
    }
    this.sync.reset();
    this.syncService.clearLocalState();
    this.store.reset(next);
    await this.router.navigateByUrl('/');
  }
}

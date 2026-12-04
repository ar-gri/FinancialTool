import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { ComdirectSync } from '../comdirect/comdirect-sync';
import { SyncService } from '../sync/sync-service';
import { StoreData } from './model';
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
    const previous = this.store.data();
    const next = resetData(previous, options.keepBudgets);
    this.store.pauseSaving();
    try {
      if (this.syncService.active) await this.uploadReset(next);
      await this.storage.reset?.();
    } catch (err) {
      this.store.replaceData(previous);
      this.store.resumeSaving();
      throw err;
    }
    this.sync.reset();
    this.syncService.clearLocalState();
    this.store.reset(next);
    await this.router.navigateByUrl('/');
  }

  /**
   * Syncs the reset data while the ledger and the login still exist, so the file in Drive gets
   * tombstones for what was deleted and other devices follow. Throws when that fails, so that
   * nothing is deleted on this device while Drive still holds the old data. Not atomic: if the
   * local deletion fails after a good upload, Drive already holds the reset.
   */
  private async uploadReset(next: StoreData): Promise<void> {
    if (this.syncService.syncing()) throw new Error('A sync is running; try again in a moment');
    this.store.replaceData(next);
    await this.syncService.syncNow();
    if (this.syncService.problem()) throw new Error('The reset could not be uploaded to Drive');
  }
}

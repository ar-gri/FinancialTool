import { inject, Injectable, InjectionToken } from '@angular/core';
import { STORAGE } from './storage';
import { Store } from './store';

/** Reloads the app window. A token so that specs do not reload the test page. */
export const RELOAD_APP = new InjectionToken<() => void>('RELOAD_APP', {
  providedIn: 'root',
  factory: () => () => location.reload(),
});

/**
 * Deletes all stored data and starts the app over. Saving is paused first so that a change made
 * meanwhile (a sync finishing, for example) cannot write the old data back. On success the
 * window reloads, which also drops every in-memory state; on failure saving resumes and the
 * error reaches the caller.
 */
@Injectable({ providedIn: 'root' })
export class AppReset {
  private readonly storage = inject(STORAGE);
  private readonly store = inject(Store);
  private readonly reload = inject(RELOAD_APP);

  async run(): Promise<void> {
    this.store.pauseSaving();
    try {
      await this.storage.reset?.();
    } catch (err) {
      this.store.resumeSaving();
      throw err;
    }
    this.reload();
  }
}

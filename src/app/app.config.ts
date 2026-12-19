import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withHashLocation } from '@angular/router';
import { routes } from './app.routes';
import { ComdirectSync } from './comdirect/comdirect-sync';
import { Store } from './data/store';
import { AppLock } from './lock/app-lock';
import { SyncService } from './sync/sync-service';
import { isoDateOf } from './transactions/add-expense-dialog';

// Hash URLs: Electron serves index.html via file://, where path URLs break on reload.
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withHashLocation()),
    provideAppInitializer(async () => {
      const store = inject(Store);
      const comdirectSync = inject(ComdirectSync);
      const deviceSync = inject(SyncService);
      const lock = inject(AppLock);
      await lock.init();
      // Not awaited: the views render skeletons until the data is in.
      void store.init().then(() => {
        store.bookDueRecurring(isoDateOf(new Date()));
        // Not awaited: a slow bank must not delay anything.
        void comdirectSync.start();
        void deviceSync.start();
      });
    }),
  ],
};

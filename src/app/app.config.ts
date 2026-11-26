import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withHashLocation } from '@angular/router';
import { routes } from './app.routes';
import { Store } from './data/store';
import { isoDateOf } from './transactions/add-expense-dialog';

// Hash URLs: Electron serves index.html via file://, where path URLs break on reload.
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withHashLocation()),
    provideAppInitializer(async () => {
      const store = inject(Store);
      await store.init();
      store.bookDueRecurring(isoDateOf(new Date()));
    }),
  ],
};

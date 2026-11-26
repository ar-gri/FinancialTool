import { Routes } from '@angular/router';
import { NAV_ENTRIES } from './nav';
import { PlaceholderView } from './placeholder-view';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: NAV_ENTRIES[0].path },
  ...NAV_ENTRIES.map((entry) => ({ path: entry.path, component: PlaceholderView })),
  { path: '**', redirectTo: NAV_ENTRIES[0].path },
];

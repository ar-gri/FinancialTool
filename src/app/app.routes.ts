import { Routes } from '@angular/router';
import { CategoriesView } from './categories/categories-view';
import { NAV_ENTRIES } from './nav';
import { OverviewView } from './overview/overview-view';
import { PlaceholderView } from './placeholder-view';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: NAV_ENTRIES[0].path },
  { path: 'overview', component: OverviewView },
  { path: 'categories', component: CategoriesView },
  ...NAV_ENTRIES.filter((entry) => !['overview', 'categories'].includes(entry.path)).map(
    (entry) => ({
      path: entry.path,
      component: PlaceholderView,
    }),
  ),
  { path: '**', redirectTo: NAV_ENTRIES[0].path },
];

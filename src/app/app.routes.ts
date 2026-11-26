import { Routes } from '@angular/router';
import { BudgetsView } from './budgets/budgets-view';
import { CategoriesView } from './categories/categories-view';
import { NAV_ENTRIES } from './nav';
import { OverviewView } from './overview/overview-view';
import { QuestsView } from './quests/quests-view';
import { PlaceholderView } from './placeholder-view';

const IMPLEMENTED = new Set(['overview', 'categories', 'budgets', 'quests']);

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: NAV_ENTRIES[0].path },
  { path: 'overview', component: OverviewView },
  { path: 'categories', component: CategoriesView },
  { path: 'budgets', component: BudgetsView },
  { path: 'quests', component: QuestsView },
  ...NAV_ENTRIES.filter((entry) => !IMPLEMENTED.has(entry.path)).map((entry) => ({
    path: entry.path,
    component: PlaceholderView,
  })),
  { path: '**', redirectTo: NAV_ENTRIES[0].path },
];

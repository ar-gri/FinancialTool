import { Routes } from '@angular/router';
import { AnnualView } from './annual/annual-view';
import { BossView } from './boss/boss-view';
import { BudgetsView } from './budgets/budgets-view';
import { CategoriesView } from './categories/categories-view';
import { ComdirectView } from './comdirect/comdirect-view';
import { GoalsView } from './goals/goals-view';
import { ImportView } from './import/import-view';
import { NAV_ENTRIES } from './nav';
import { OverviewView } from './overview/overview-view';
import { QuestsView } from './quests/quests-view';
import { PlaceholderView } from './placeholder-view';
import { RecurringView } from './recurring/recurring-view';
import { RulesView } from './rules/rules-view';
import { SyncView } from './sync/sync-view';
import { TransactionsView } from './transactions/transactions-view';
import { TransferView } from './transfer/transfer-view';
import { WardrobeView } from './wardrobe/wardrobe-view';

const IMPLEMENTED = new Set([
  'overview',
  'categories',
  'budgets',
  'quests',
  'recurring',
  'import',
  'rules',
  'annual',
  'comdirect',
  'wardrobe',
  'boss-battle',
  'goals',
  'transactions',
  'transfer',
  'sync',
]);

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: NAV_ENTRIES[0].path },
  { path: 'overview', component: OverviewView },
  { path: 'categories', component: CategoriesView },
  { path: 'budgets', component: BudgetsView },
  { path: 'quests', component: QuestsView },
  { path: 'import', component: ImportView },
  { path: 'rules', component: RulesView },
  { path: 'recurring', component: RecurringView },
  { path: 'comdirect', component: ComdirectView },
  { path: 'annual', component: AnnualView },
  { path: 'wardrobe', component: WardrobeView },
  { path: 'boss-battle', component: BossView },
  { path: 'goals', component: GoalsView },
  { path: 'transactions', component: TransactionsView },
  { path: 'transfer', component: TransferView },
  { path: 'sync', component: SyncView },
  ...NAV_ENTRIES.filter((entry) => !IMPLEMENTED.has(entry.path)).map((entry) => ({
    path: entry.path,
    component: PlaceholderView,
  })),
  { path: '**', redirectTo: NAV_ENTRIES[0].path },
];

import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { NAV_ENTRIES } from './nav';
import { ThemeService } from './theme';
import { AddExpenseDialog } from './transactions/add-expense-dialog';
import { ExpenseDialog } from './transactions/expense-dialog';

@Component({
  imports: [AddExpenseDialog, RouterLink, RouterLinkActive, RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly navEntries = NAV_ENTRIES;
  protected readonly theme = inject(ThemeService);
  protected readonly expenseDialog = inject(ExpenseDialog);
  protected readonly themeLabel = computed(
    () => ({ system: 'System', light: 'Light', dark: 'Dark' })[this.theme.preference()],
  );
  protected readonly themeIcon = computed(
    () => ({ system: '自', light: '日', dark: '月' })[this.theme.preference()],
  );

  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly viewTitle = computed(() => {
    const path = this.router.parseUrl(this.url()).root.children['primary']?.segments[0]?.path;
    return NAV_ENTRIES.find((entry) => entry.path === path)?.title ?? '';
  });
}

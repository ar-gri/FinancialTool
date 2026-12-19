import { Component, inject, signal } from '@angular/core';
import { AppReset } from '../data/app-reset';
import { TPipe } from '../i18n/t.pipe';
import { Icon } from '../ui/icon';
import { Button } from '../ui/button';

/** Sidebar button that, after a confirmation, deletes all data in place and reports when it is done. */
@Component({
  selector: 'app-reset-control',
  imports: [Button, Icon, TPipe],
  host: { '(document:keydown.escape)': 'cancel()' },
  styleUrl: './reset-control.css',
  templateUrl: './reset-control.html',
})
export class ResetControl {
  private readonly appReset = inject(AppReset);

  protected readonly open = signal(false);
  protected readonly working = signal(false);
  protected readonly failed = signal(false);
  protected readonly done = signal(false);
  /** After the first yes, the dialog asks whether the budgets go too. */
  protected readonly askingBudgets = signal(false);

  protected show(): void {
    this.failed.set(false);
    this.done.set(false);
    this.askingBudgets.set(false);
    this.open.set(true);
  }

  /** Closing is blocked while the deletion runs, so the user cannot miss a failure. */
  protected cancel(): void {
    if (!this.working()) this.open.set(false);
  }

  protected askBudgets(): void {
    this.failed.set(false);
    this.askingBudgets.set(true);
  }

  protected async confirm(keepBudgets: boolean): Promise<void> {
    this.working.set(true);
    this.failed.set(false);
    try {
      await this.appReset.run({ keepBudgets });
      this.done.set(true);
    } catch {
      this.failed.set(true);
    } finally {
      this.working.set(false);
    }
  }
}

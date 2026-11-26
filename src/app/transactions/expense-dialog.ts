import { Injectable, signal } from '@angular/core';

/** Whether the add-expense dialog is open. Any view can open it; `AddExpenseDialog` renders it. */
@Injectable({ providedIn: 'root' })
export class ExpenseDialog {
  private readonly openState = signal(false);
  readonly isOpen = this.openState.asReadonly();

  show(): void {
    this.openState.set(true);
  }

  hide(): void {
    this.openState.set(false);
  }
}

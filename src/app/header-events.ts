import { Injectable, signal } from '@angular/core';

/** Events raised by the shared header that other parts of the app react to. */
@Injectable({ providedIn: 'root' })
export class HeaderEvents {
  private readonly requests = signal(0);

  /** Counts clicks on `＋ Add expense`; the add-expense dialog opens when it changes. */
  readonly addExpenseRequested = this.requests.asReadonly();

  requestAddExpense(): void {
    this.requests.update((n) => n + 1);
  }
}

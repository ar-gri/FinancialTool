import { formatEuros } from '../budgets/parse-euros';
import { Component, computed, inject, signal } from '@angular/core';
import { MoneyPipe } from '../data/money.pipe';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { RecurrenceInterval, RecurringItem } from '../data/model';
import { intervalMonths, MAX_EVERY_MONTHS, monthlyTotal, scheduleText } from '../data/recurrence';
import { detectRecurring, RecurringProposal } from '../data/recurring-detect';
import { fixedCostTransactions } from '../data/selectors';
import { RecurringFields, Store } from '../data/store';
import { parseAmount } from '../transactions/amount';
import { isoDateOf } from '../transactions/add-expense-dialog';
import { DatePicker } from '../ui/date-picker';
import { EmptyState } from '../ui/empty-state';
import { Field } from '../ui/field';
import { Tag } from '../ui/tag';
import { Icon } from '../ui/icon';
import { Button } from '../ui/button';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';

type Repeat = 'monthly' | 'months' | 'yearly';

interface Draft {
  /** Id of the item being edited; `null` for a new one. */
  id: string | null;
  name: string;
  amount: string;
  categoryId: string;
  repeat: Repeat;
  everyMonths: string;
  nextDue: string;
}

@Component({
  selector: 'app-recurring-view',
  imports: [Field, Button, DatePicker, Icon, EmptyState, MoneyPipe, Tag, TPipe, List, ListRow],
  styleUrl: './recurring-view.css',
  templateUrl: './recurring-view.html',
})
export class RecurringView {
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);

  protected readonly categories = this.store.categories;
  protected readonly maxEveryMonths = MAX_EVERY_MONTHS;
  protected readonly total = computed(() => monthlyTotal(this.store.recurring()));
  protected readonly rows = computed(() => {
    const categories = new Map(this.store.categories().map((c) => [c.id, c]));
    return this.store
      .recurring()
      .map((item) => ({
        item,
        category: categories.get(item.categoryId),
        schedule: scheduleText(item, this.i18n),
      }))
      .sort((a, b) => a.item.nextDue.localeCompare(b.item.nextDue));
  });

  /** Regular payees in the bookings that no recurring item covers and the user has not dismissed. */
  protected readonly proposals = computed(() => {
    const categories = new Map(this.store.categories().map((c) => [c.id, c]));
    return detectRecurring(
      this.store.transactions(),
      this.store.recurring(),
      this.store.dismissedRecurring(),
      isoDateOf(new Date()),
    ).map((proposal) => ({
      proposal,
      category: categories.get(proposal.categoryId),
      schedule: scheduleText(
        {
          ...proposal,
          id: proposal.key,
          paused: false,
        },
        this.i18n,
      ),
    }));
  });

  /** Transactions of the selected month in fixed-cost categories that no recurring item booked. */
  protected readonly fixedTransactions = computed(() => {
    const categories = new Map(this.store.categories().map((c) => [c.id, c]));
    return fixedCostTransactions(
      this.store.categories(),
      this.store.transactions(),
      this.store.selectedMonth(),
    ).map((transaction) => ({ transaction, category: categories.get(transaction.categoryId) }));
  });

  protected readonly draft = signal<Draft | null>(null);
  protected readonly error = signal<string | null>(null);
  /** Id of the item whose delete awaits confirmation. */
  protected readonly confirmingId = signal<string | null>(null);

  protected startNew(): void {
    this.error.set(null);
    this.draft.set({
      id: null,
      name: '',
      amount: '',
      categoryId: this.store.categories()[0]?.id ?? '',
      repeat: 'monthly',
      everyMonths: '2',
      nextDue: isoDateOf(new Date()),
    });
  }

  protected edit(item: RecurringItem): void {
    this.error.set(null);
    const months = intervalMonths(item);
    this.draft.set({
      id: item.id,
      name: item.name,
      amount: formatEuros(item.amountCents, 'always'),
      categoryId: item.categoryId,
      repeat: months === 1 ? 'monthly' : months === 12 ? 'yearly' : 'months',
      everyMonths: String(months >= 2 && months !== 12 ? months : 2),
      nextDue: item.nextDue,
    });
  }

  protected patch(change: Partial<Draft>): void {
    this.draft.update((d) => (d ? { ...d, ...change } : d));
  }

  protected save(): void {
    const d = this.draft();
    if (!d) return;
    const amountCents = parseAmount(d.amount);
    if (amountCents === null) {
      this.error.set(this.i18n.t('recurring.errorAmount'));
      return;
    }
    const interval: RecurrenceInterval = d.repeat;
    const fields: RecurringFields = {
      name: d.name,
      amountCents,
      categoryId: d.categoryId,
      interval,
      everyMonths: d.repeat === 'months' ? Number(d.everyMonths) : undefined,
      nextDue: d.nextDue,
    };
    const ok = d.id
      ? this.store.updateRecurring(d.id, fields)
      : this.store.addRecurring(fields) !== null;
    if (!ok) {
      this.error.set(this.i18n.t('recurring.errorFields', { max: MAX_EVERY_MONTHS }));
      return;
    }
    // A start date in the past is booked right away, like missed dates at app start.
    this.store.bookDueRecurring(isoDateOf(new Date()));
    this.cancel();
  }

  protected cancel(): void {
    this.error.set(null);
    this.draft.set(null);
  }

  protected togglePause(item: RecurringItem): void {
    this.store.setRecurringPaused(item.id, !item.paused, isoDateOf(new Date()));
  }

  protected accept(proposal: RecurringProposal): void {
    this.store.acceptRecurringProposal(proposal);
  }

  protected dismiss(proposal: RecurringProposal): void {
    this.store.dismissRecurringProposal(proposal.key);
  }

  protected askDelete(id: string): void {
    this.confirmingId.set(id);
  }

  protected confirmDelete(id: string): void {
    this.store.deleteRecurring(id);
    this.confirmingId.set(null);
    if (this.draft()?.id === id) this.cancel();
  }
}

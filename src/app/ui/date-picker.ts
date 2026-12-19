import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { daysInMonth, formatIsoDate, isValidDueDate, parseIsoDate } from '../data/recurrence';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { Dialog } from './dialog';
import { Button } from './button';

/**
 * A day field with a calendar in the app's theme, in place of the browser's `<input type="date">`
 * whose popup cannot be styled. `value` is `YYYY-MM-DD`, or empty for no day.
 */
@Component({
  selector: 'app-date-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TPipe],
  styleUrl: './date-picker.css',
  templateUrl: './date-picker.html',
  host: {
    '(document:click)': 'closeOnOutsideClick($event)',
    '(keydown.escape)': 'closeOnEscape($event)',
  },
})
export class DatePicker {
  private readonly i18n = inject(I18n);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly value = model('');
  /** Accessible name of the trigger. */
  readonly label = input('');
  /** Shows a button that empties the field. */
  readonly clearable = input(false);

  protected readonly open = signal(false);
  protected readonly viewYear = signal(new Date().getFullYear());
  /** 1-based. */
  protected readonly viewMonth = signal(new Date().getMonth() + 1);

  protected readonly text = computed(() => {
    const value = this.value();
    if (!isValidDueDate(value)) return '';
    const { year, month, day } = parseIsoDate(value);
    return new Date(year, month - 1, day).toLocaleDateString(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  });

  protected readonly monthLabel = computed(() =>
    this.i18n.formatMonthYear(this.viewYear(), this.viewMonth()),
  );

  /** Monday first. 2024-01-01 was a Monday. */
  protected readonly weekdays = computed(() =>
    Array.from({ length: 7 }, (_, index) =>
      new Date(2024, 0, 1 + index).toLocaleDateString(this.i18n.locale(), { weekday: 'short' }),
    ),
  );

  protected readonly days = computed(() => {
    const year = this.viewYear();
    const month = this.viewMonth();
    const leading = (new Date(year, month - 1, 1).getDay() + 6) % 7;
    const today = this.today();
    const cells: ({ iso: string; day: number; selected: boolean; today: boolean } | null)[] =
      Array.from({ length: leading }, () => null);
    for (let day = 1; day <= daysInMonth(year, month); day++) {
      const iso = formatIsoDate(year, month, day);
      cells.push({ iso, day, selected: iso === this.value(), today: iso === today });
    }
    return cells;
  });

  protected toggle(): void {
    if (this.open()) {
      this.close();
      return;
    }
    const value = this.value();
    const anchor = isValidDueDate(value) ? parseIsoDate(value) : parseIsoDate(this.today());
    this.viewYear.set(anchor.year);
    this.viewMonth.set(anchor.month);
    this.open.set(true);
    afterNextRender(
      () =>
        (
          this.element('.day.selected') ??
          this.element('.day.today') ??
          this.element('.day')
        )?.focus(),
      { injector: this.injector },
    );
  }

  protected step(delta: number): void {
    const index = this.viewYear() * 12 + (this.viewMonth() - 1) + delta;
    this.viewYear.set(Math.floor(index / 12));
    this.viewMonth.set((index % 12) + 1);
  }

  protected pick(iso: string): void {
    this.value.set(iso);
    this.close();
  }

  protected pickToday(): void {
    this.pick(this.today());
  }

  protected clear(): void {
    this.pick('');
  }

  /** Closes the popover and gives focus back to the trigger, so keyboard users keep their place. */
  protected close(): void {
    if (this.open()) this.element('.trigger')?.focus();
    this.open.set(false);
  }

  /** Escape closes an open popover only; a closed picker leaves it to the dialog around it. */
  protected closeOnEscape(event: Event): void {
    if (!this.open()) return;
    event.stopPropagation();
    this.close();
  }

  protected closeOnOutsideClick(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node))
      this.open.set(false);
  }

  private today(): string {
    const now = new Date();
    return formatIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }

  private element(selector: string): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(selector);
  }
}

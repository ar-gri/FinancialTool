import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { monthKeyOf, formatMonthKey, parseMonthKey } from '../data/month';
import { Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';

/** The month label of the header; opens a year and month grid to jump to any month. */
@Component({
  selector: 'app-month-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe],
  styleUrl: './month-picker.css',
  templateUrl: './month-picker.html',
  host: {
    '(document:click)': 'closeOnOutsideClick($event)',
    '(keydown.escape)': 'close()',
  },
})
export class MonthPicker {
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly open = signal(false);
  /** The year the grid shows; follows the selected month whenever the picker opens. */
  protected readonly year = signal(parseMonthKey(this.store.selectedMonth()).year);

  protected readonly label = computed(() => {
    const { year, month } = parseMonthKey(this.store.selectedMonth());
    return this.i18n.formatMonthYear(year, month);
  });

  protected readonly months = computed(() => {
    const selected = this.store.selectedMonth();
    const current = monthKeyOf(new Date());
    const year = this.year();
    return Array.from({ length: 12 }, (_, index) => {
      const key = formatMonthKey(year, index + 1);
      return {
        key,
        number: index + 1,
        name: new Date(year, index, 1).toLocaleDateString(this.i18n.locale(), { month: 'short' }),
        selected: key === selected,
        current: key === current,
      };
    });
  });

  protected toggle(): void {
    if (!this.open()) this.year.set(parseMonthKey(this.store.selectedMonth()).year);
    this.open.update((isOpen) => !isOpen);
  }

  protected stepYear(delta: number): void {
    this.year.update((year) => year + delta);
  }

  protected pick(key: string): void {
    this.store.selectMonth(key);
    this.open.set(false);
  }

  protected close(): void {
    this.open.set(false);
  }

  protected closeOnOutsideClick(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { monthKeyOf, formatMonthKey, parseMonthKey } from '../data/month';
import { Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { Dialog } from './dialog';
import { Button } from './button';
import { Stepper } from './stepper';

/** The month label of the header; opens a year and month grid to jump to any month. */
@Component({
  selector: 'app-month-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Stepper, TPipe],
  styleUrl: './month-picker.css',
  templateUrl: './month-picker.html',
  host: {
    '(document:click)': 'closeOnOutsideClick($event)',
    '(keydown.escape)': 'closeOnEscape($event)',
  },
})
export class MonthPicker {
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  private readonly injector = inject(Injector);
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
    if (this.open()) {
      this.close();
      return;
    }
    this.year.set(parseMonthKey(this.store.selectedMonth()).year);
    this.open.set(true);
    afterNextRender(() => (this.element('.cell.selected') ?? this.element('.cell'))?.focus(), {
      injector: this.injector,
    });
  }

  protected stepYear(delta: number): void {
    this.year.update((year) => year + delta);
  }

  protected pick(key: string): void {
    this.store.selectMonth(key);
    this.close();
  }

  /** Escape closes an open popover only; a closed picker leaves it to the dialog around it. */
  protected closeOnEscape(event: Event): void {
    if (!this.open()) return;
    event.stopPropagation();
    this.close();
  }

  /** Closes the popover and gives focus back to the trigger, so keyboard users keep their place. */
  protected close(): void {
    if (this.open()) this.element('.trigger')?.focus();
    this.open.set(false);
  }

  private element(selector: string): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(selector);
  }

  protected closeOnOutsideClick(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node))
      this.open.set(false);
  }
}

import { Pipe, PipeTransform } from '@angular/core';
import { Cents } from './model';

export type Fractions = 'auto' | 'always' | 'never';

/**
 * Formats integer cents as de-DE euros, e.g. `184200` -> `1.842 €`.
 * `auto` hides the decimals for whole euros and shows two otherwise.
 */
@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(cents: Cents, fractions: Fractions = 'auto'): string {
    const digits = fractions === 'always' || (fractions === 'auto' && cents % 100 !== 0) ? 2 : 0;
    return new Intl.NumberFormat('de-DE', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(cents / 100);
  }
}

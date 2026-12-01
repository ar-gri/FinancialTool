import { inject, Pipe, PipeTransform } from '@angular/core';
import { TextKey } from './en';
import { I18n } from './i18n';

/** Impure so bindings re-evaluate when the language signal changes. */
@Pipe({ name: 't', pure: false })
export class TPipe implements PipeTransform {
  private readonly i18n = inject(I18n);

  transform(key: TextKey | (string & {}), params?: Record<string, string | number>): string {
    return this.i18n.t(key, params);
  }
}

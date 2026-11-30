import { computed, inject, Injectable } from '@angular/core';
import { Language } from '../data/model';
import { Store } from '../data/store';
import { de } from './de';
import { en, TextKey } from './en';

const DICTIONARIES: Record<Language, Record<string, string>> = { en, de };
const LOCALES: Record<Language, string> = { en: 'en-US', de: 'de-DE' };

export function systemLanguage(navigatorLanguage: string): Language {
  return navigatorLanguage.toLowerCase().startsWith('de') ? 'de' : 'en';
}

/** UI language: the saved choice, else the browser language. */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly store = inject(Store);

  readonly language = computed<Language>(
    () => this.store.settings().language ?? systemLanguage(globalThis.navigator?.language ?? ''),
  );
  readonly locale = computed(() => LOCALES[this.language()]);

  /** Looks up `key` in the current language, then English, then returns the key itself. */
  t(key: TextKey | (string & {}), params?: Record<string, string | number>): string {
    const text = DICTIONARIES[this.language()][key] ?? en[key as TextKey] ?? key;
    if (!params) return text;
    return text.replace(/\{(\w+)\}/g, (match, name: string) =>
      name in params ? String(params[name]) : match,
    );
  }

  setLanguage(language: Language): void {
    this.store.update((data) => ({ ...data, settings: { ...data.settings, language } }));
  }

  /** `month` is 1-based, e.g. "November 2026". */
  formatMonthYear(year: number, month: number): string {
    return new Date(year, month - 1, 1).toLocaleDateString(this.locale(), {
      month: 'long',
      year: 'numeric',
    });
  }

  /** `YYYY-MM-DD` as "2 Nov" in English and "2. Nov." in German. */
  formatShortDate(isoDate: string): string {
    const [year, month, day] = isoDate.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    if (this.language() === 'de') {
      return date.toLocaleDateString(this.locale(), { day: 'numeric', month: 'short' });
    }
    const monthName = date.toLocaleDateString(this.locale(), { month: 'short' });
    return `${day} ${monthName}`;
  }
}

import { en, TextKey } from './en';

export type TranslateParams = Record<string, string | number>;

export type Translate = (key: TextKey, params?: TranslateParams) => string;

/** Replaces `{name}` placeholders with `params[name]`; unknown placeholders stay as written. */
export function interpolate(text: string, params?: TranslateParams): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

/** English output, used when no translate function is passed. */
export const englishTranslate: Translate = (key, params) => interpolate(en[key], params);

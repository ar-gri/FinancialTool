import { InjectionToken } from '@angular/core';

/** The URLs the Android launcher shortcuts open; keep in sync with `res/xml/shortcuts.xml`. */
export const QUICK_ADD_URL = 'app.financialtool://add-expense';
export const BUDGETS_URL = 'app.financialtool://budgets';

export type ShortcutTarget = 'add-expense' | 'budgets';

const TARGETS: Record<string, ShortcutTarget> = {
  [QUICK_ADD_URL]: 'add-expense',
  [BUDGETS_URL]: 'budgets',
};

/** Calls the handler each time a launcher shortcut asks for the add-expense dialog or Budgets. */
export interface QuickAdd {
  onRequested(handler: (target: ShortcutTarget) => void): void;
}

interface CapacitorGlobal {
  nativePromise?: (plugin: string, method: string, options: object) => Promise<unknown>;
  nativeCallback?: (
    plugin: string,
    method: string,
    options: object,
    callback: (data: unknown) => void,
  ) => unknown;
}

const targetOf = (data: unknown): ShortcutTarget | undefined => {
  const url = (data as { url?: unknown } | null)?.url;
  return typeof url === 'string' ? TARGETS[url] : undefined;
};

/**
 * Reads `@capacitor/app` URL events: `getLaunchUrl` for a cold start through the shortcut and
 * `appUrlOpen` for a start while the app is already running. `null` outside Capacitor.
 */
export function nativeQuickAdd(win: object): QuickAdd | null {
  const capacitor = (win as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!capacitor?.nativePromise || !capacitor.nativeCallback) return null;
  return {
    onRequested(handler) {
      capacitor.nativeCallback!('App', 'addListener', { eventName: 'appUrlOpen' }, (data) => {
        const target = targetOf(data);
        if (target) handler(target);
      });
      capacitor.nativePromise!('App', 'getLaunchUrl', {}).then(
        (data) => {
          const target = targetOf(data);
          if (target) handler(target);
        },
        () => undefined,
      );
    },
  };
}

export const QUICK_ADD = new InjectionToken<QuickAdd | null>('QUICK_ADD', {
  providedIn: 'root',
  factory: () => (typeof window === 'undefined' ? null : nativeQuickAdd(window)),
});

import { InjectionToken } from '@angular/core';

/** The URL the Android launcher shortcut opens; keep in sync with `res/xml/shortcuts.xml`. */
export const QUICK_ADD_URL = 'app.financialtool://add-expense';

/** Calls the handler each time the launcher shortcut asks for the add-expense dialog. */
export interface QuickAdd {
  onRequested(handler: () => void): void;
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

const isQuickAdd = (data: unknown): boolean =>
  (data as { url?: unknown } | null)?.url === QUICK_ADD_URL;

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
        if (isQuickAdd(data)) handler();
      });
      capacitor.nativePromise!('App', 'getLaunchUrl', {}).then(
        (data) => {
          if (isQuickAdd(data)) handler();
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

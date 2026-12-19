import { InjectionToken } from '@angular/core';

/** The Android back button: a listener for the presses and a way to leave the app. */
export interface BackButton {
  onPressed(handler: () => void): void;
  exitApp(): void;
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

/**
 * Reads the `backButton` event of `@capacitor/app`. Listening switches off the plugin's default
 * of going back in the web view or leaving the app, so the handler decides. `null` outside Capacitor.
 */
export function nativeBackButton(win: object): BackButton | null {
  const capacitor = (win as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!capacitor?.nativePromise || !capacitor.nativeCallback) return null;
  return {
    onPressed(handler) {
      capacitor.nativeCallback!('App', 'addListener', { eventName: 'backButton' }, () => handler());
    },
    exitApp() {
      capacitor.nativePromise!('App', 'exitApp', {}).catch(() => undefined);
    },
  };
}

export const BACK_BUTTON = new InjectionToken<BackButton | null>('BACK_BUTTON', {
  providedIn: 'root',
  factory: () => (typeof window === 'undefined' ? null : nativeBackButton(window)),
});

import { InjectionToken } from '@angular/core';

/** The native `SystemBars` plugin (`SystemBarsPlugin.java`). */
export interface SystemBars {
  /** Tints the status and navigation bar icons for the app theme: dark icons on light, light on dark. */
  setTheme(theme: 'light' | 'dark'): Promise<void>;
}

type NativeCall = (plugin: string, method: string, options: object) => Promise<unknown>;

/** The plugin through `Capacitor.nativePromise`, as the other native bridges do. `null` outside Capacitor. */
export function nativeSystemBars(win: object): SystemBars | null {
  const capacitor = (win as { Capacitor?: { nativePromise?: NativeCall } }).Capacitor;
  const call = capacitor?.nativePromise;
  if (!call) return null;
  return {
    setTheme: (theme) => call.call(capacitor, 'SystemBars', 'setTheme', { theme }) as Promise<void>,
  };
}

export const SYSTEM_BARS = new InjectionToken<SystemBars | null>('SYSTEM_BARS', {
  providedIn: 'root',
  factory: () => (typeof window === 'undefined' ? null : nativeSystemBars(window)),
});

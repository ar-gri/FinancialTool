import { InjectionToken } from '@angular/core';

/** Texts for the Android notifications; the native side has no translations of its own. */
export interface KeepAliveTexts {
  title: string;
  text: string;
}

/** The native `KeepAlive` plugin (`KeepAlivePlugin.java`). */
export interface KeepAlive {
  /** Keeps the app process running, with a persistent notification, while a comdirect session is active. */
  start(texts: KeepAliveTexts): Promise<void>;
  stop(): Promise<void>;
  /** A one-off notification that opens the app, for a session that ended while the app is in the background. */
  notify(texts: KeepAliveTexts): Promise<void>;
}

interface CapacitorGlobal {
  nativePromise?: (plugin: string, method: string, options: object) => Promise<unknown>;
}

/** The plugin through `Capacitor.nativePromise`, as the other native bridges do. `null` outside Capacitor. */
export function nativeKeepAlive(win: object): KeepAlive | null {
  const capacitor = (win as { Capacitor?: CapacitorGlobal }).Capacitor;
  const call = capacitor?.nativePromise;
  if (!call) return null;
  const method = (name: string) => (options?: object) =>
    call.call(capacitor, 'KeepAlive', name, options ?? {});
  return { start: method('start'), stop: method('stop'), notify: method('notify') } as KeepAlive;
}

export const KEEP_ALIVE = new InjectionToken<KeepAlive | null>('KEEP_ALIVE', {
  providedIn: 'root',
  factory: () => (typeof window === 'undefined' ? null : nativeKeepAlive(window)),
});

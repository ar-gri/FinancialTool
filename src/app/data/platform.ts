export type Platform = 'electron' | 'capacitor' | 'browser';

interface PlatformWindow {
  kakeibo?: unknown;
  Capacitor?: { isNativePlatform?: () => boolean };
}

/** Which shell hosts the app: Electron injects `kakeibo` via preload, Capacitor injects `Capacitor` natively. */
export function detectPlatform(win: PlatformWindow): Platform {
  if (win.kakeibo) return 'electron';
  if (win.Capacitor?.isNativePlatform?.()) return 'capacitor';
  return 'browser';
}

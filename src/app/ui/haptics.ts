/** Duration in ms of the short tick that confirms a tap. */
const TICK_MS = 8;
/** Two pulses that confirm a saved entry. */
const SUCCESS_PATTERN = [14, 40, 22];

/** Patterns as `[vibrate, pause, vibrate, ...]` in ms, one per game moment so they feel different. */
export type HapticMoment = 'level-up' | 'quest' | 'boss-defeated' | 'boss-escaped' | 'item';
const MOMENT_PATTERNS: Record<HapticMoment, number[]> = {
  /** Three pulses that grow. */
  'level-up': [15, 60, 30, 60, 60],
  /** One firm pulse and a soft one. */
  quest: [40, 80, 15],
  /** A long fanfare with a heavy finish. */
  'boss-defeated': [30, 50, 30, 50, 30, 50, 120],
  /** One long, low pulse: the boss got away. */
  'boss-escaped': [80, 60, 40],
  /** A quick sparkle of tiny pulses. */
  item: [10, 40, 10, 40, 10, 40, 10],
};

interface NativeCapacitor {
  nativePromise?: (plugin: string, method: string, options: object) => Promise<unknown>;
  isNativePlatform?: () => boolean;
}

let enabled = true;
/** Pending native pulses of the pattern that plays now, so a new pattern can replace it. */
let timers: ReturnType<typeof setTimeout>[] = [];

/** The settings switch: off silences every haptic. */
export function setHapticsEnabled(on: boolean): void {
  enabled = on;
  if (!on) stop();
}

function stop(): void {
  timers.forEach(clearTimeout);
  timers = [];
}

/** The `@capacitor/haptics` plugin in the Android shell; `null` in a browser or on desktop. */
function nativePlugin(): NativeCapacitor | null {
  const capacitor = (globalThis as { Capacitor?: NativeCapacitor }).Capacitor;
  if (!capacitor?.nativePromise || capacitor.isNativePlatform?.() === false) return null;
  return capacitor;
}

/**
 * The WebView may ignore `navigator.vibrate`, so inside the Android shell the native plugin plays
 * the pattern pulse by pulse. If the plugin is not installed it falls back to the web API.
 */
function playNative(capacitor: NativeCapacitor, pattern: number[]): void {
  stop();
  let at = 0;
  pattern.forEach((ms, i) => {
    if (i % 2 === 0) {
      timers.push(
        setTimeout(() => {
          capacitor.nativePromise!('Haptics', 'vibrate', { duration: ms }).catch(() => {
            // Plugin missing or refused: try the web API for the rest of the pattern.
            stop();
            navigator.vibrate?.(pattern.slice(i));
          });
        }, at),
      );
    }
    at += ms;
  });
}

function vibrate(pattern: number | number[]): void {
  if (!enabled) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
  const steps = Array.isArray(pattern) ? pattern : [pattern];
  const native = nativePlugin();
  if (native) return playNative(native, steps);
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  navigator.vibrate(pattern);
}

/** A light tick for taps on controls. Does nothing where the device cannot vibrate (iOS, desktop). */
export function tapHaptic(): void {
  vibrate(TICK_MS);
}

/** A double pulse after something was saved. */
export function successHaptic(): void {
  vibrate(SUCCESS_PATTERN);
}

/** The pattern of a game moment: level-up, quest done, boss defeated or item unlocked. */
export function momentHaptic(moment: HapticMoment): void {
  vibrate(MOMENT_PATTERNS[moment]);
}

/** Controls that give a tick when tapped. */
export const HAPTIC_TARGETS = 'button, a[href], [role="radio"], [role="tab"], summary';

/** Whether a click on `target` should tick: a control that is not disabled. */
export function isHapticTarget(target: EventTarget | null): boolean {
  const control = (target as Element | null)?.closest?.(HAPTIC_TARGETS);
  return !!control && !control.matches(':disabled, [aria-disabled="true"]');
}

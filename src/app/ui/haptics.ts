/** Duration in ms of the short tick that confirms a tap. */
const TICK_MS = 8;
/** Two pulses that confirm a saved entry. */
const SUCCESS_PATTERN = [14, 40, 22];

/** A longer rising pattern for a big win. */
const CELEBRATE_PATTERN = [20, 50, 20, 50, 60];

function vibrate(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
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

/** A rising pattern when a celebration opens. */
export function celebrateHaptic(): void {
  vibrate(CELEBRATE_PATTERN);
}

/** Controls that give a tick when tapped. */
export const HAPTIC_TARGETS = 'button, a[href], [role="radio"], [role="tab"], summary';

/** Whether a click on `target` should tick: a control that is not disabled. */
export function isHapticTarget(target: EventTarget | null): boolean {
  const control = (target as Element | null)?.closest?.(HAPTIC_TARGETS);
  return !!control && !control.matches(':disabled, [aria-disabled="true"]');
}

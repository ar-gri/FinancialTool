/** Horizontal travel in px a swipe needs before it switches the view. */
export const SWIPE_MIN_DISTANCE = 60;

/**
 * The direction of a swipe: `1` for a swipe to the left (next view on the right),
 * `-1` for a swipe to the right (previous view), `0` when the gesture is too short
 * or more vertical than horizontal, as in scrolling.
 */
export function swipeDirection(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}

/**
 * Whether a touch starting on `target` may be a swipe: not inside a control, a horizontal scroller
 * or a `data-row-swipe` element, which handles its own horizontal swipe.
 */
export function canStartSwipe(target: EventTarget | null, boundary: Element): boolean {
  for (let el = target as Element | null; el && el !== boundary; el = el.parentElement) {
    if (el.matches('input, textarea, select, [contenteditable], [role="dialog"], [data-row-swipe]'))
      return false;
    if (el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX.match(/auto|scroll/)) {
      return false;
    }
  }
  return true;
}

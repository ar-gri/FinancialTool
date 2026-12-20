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
 * or an element marked `data-no-swipe` (the donut owns the horizontal drag).
 */
export function canStartSwipe(target: EventTarget | null, boundary: Element): boolean {
  for (let el = target as Element | null; el && el !== boundary; el = el.parentElement) {
    if (
      el.matches('input, textarea, select, [contenteditable], [role="dialog"], [data-no-swipe]')
    ) {
      return false;
    }
    if (el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX.match(/auto|scroll/)) {
      return false;
    }
  }
  return true;
}

/** Downward travel in px after which releasing the More sheet closes it. */
export const SHEET_CLOSE_DISTANCE = 80;

/** How far the sheet follows a finger: it only moves down, never above its resting place. */
export function sheetDragOffset(dy: number): number {
  return Math.max(0, dy);
}

/** Whether releasing the sheet after dragging it `dy` px down closes it (otherwise it snaps back). */
export function shouldCloseSheet(dy: number): boolean {
  return dy >= SHEET_CLOSE_DISTANCE;
}

/** Upward travel in px on the tab bar that opens the More sheet. */
export const SHEET_OPEN_DISTANCE = 40;

/** Whether a gesture of `dx`/`dy` px on the tab bar is a clear swipe up (not a tap or a sideways drag). */
export function shouldOpenSheet(dx: number, dy: number): boolean {
  return -dy >= SHEET_OPEN_DISTANCE && -dy >= Math.abs(dx) * 1.5;
}

/** Entries with their own phone tab, in swipe order; every other entry sits behind More. */
export const TAB_PATHS = ['overview', 'budgets', 'transactions'];

/**
 * The single swipe order: Overview, Budgets, Transactions, then every view behind More.
 * The More views come after Transactions, so a swipe right (`-1`) on any of them goes to
 * Transactions, and the slide animation follows the same direction. Returns the path
 * the swipe leads to, or `undefined` at the ends.
 */
export function swipeNeighbour(path: string, direction: -1 | 1): string | undefined {
  if (!path) return undefined;
  const index = TAB_PATHS.indexOf(path);
  if (index < 0) return direction === -1 ? TAB_PATHS[TAB_PATHS.length - 1] : undefined;
  return TAB_PATHS[index + direction];
}

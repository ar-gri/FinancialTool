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

/** Finger travel in px after which a drag has picked its axis. */
export const AXIS_LOCK_DISTANCE = 10;

/**
 * The axis a drag belongs to, decided once by its first clear movement: `x` for a mostly
 * horizontal drag, `y` otherwise (scroll or pull), `null` while the finger has barely moved.
 * The caller keeps the result, so a drag that began vertical never turns into a view swipe.
 */
export function lockAxis(dx: number, dy: number): 'x' | 'y' | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK_DISTANCE) return null;
  return Math.abs(dx) >= Math.abs(dy) * 1.5 ? 'x' : 'y';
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

/** Travel in px after which releasing the More sheet settles it (open or closed), in either direction. */
export const SHEET_SETTLE_DISTANCE = 80;

/** Speed in px/ms above which a quick flick settles the sheet even over a short distance. */
export const SHEET_FLICK_SPEED = 0.5;

/** A flick must travel at least this far (px): finger jitter during a tap is fast but tiny and must stay a tap. */
export const SHEET_FLICK_MIN_DISTANCE = 16;

/** A release this long after the last move counts as a held finger, not a flick. */
const FLICK_MAX_IDLE_MS = 100;

/** Finger speed of a drag, measured on the last move so a flick at the end is recognised. */
export class DragSpeed {
  private y = 0;
  private time = 0;
  private current = 0;

  start(y: number, time: number): void {
    this.y = y;
    this.time = time;
    this.current = 0;
  }

  move(y: number, time: number): void {
    const dt = time - this.time;
    if (dt > 0) this.current = (y - this.y) / dt;
    this.y = y;
    this.time = time;
  }

  /** Signed px/ms (positive = downwards) at release time `time`; zero if the finger rested. */
  at(time: number): number {
    return time - this.time > FLICK_MAX_IDLE_MS ? 0 : this.current;
  }
}

/** How far the open sheet follows a finger: it only moves down, never above its resting place. */
export function sheetDragOffset(dy: number): number {
  return Math.max(0, dy);
}

/** How far the closed sheet follows a finger that drags up from the tab bar (a negative offset). */
export function sheetLiftOffset(dy: number): number {
  return Math.min(0, dy);
}

/** Whether travel of `distance` px in the settling direction at `speed` px/ms (same direction) settles the sheet. */
function settles(distance: number, speed: number): boolean {
  return distance >= SHEET_SETTLE_DISTANCE || (distance >= SHEET_FLICK_MIN_DISTANCE && speed >= SHEET_FLICK_SPEED);
}

/** Whether releasing the open sheet after dragging it `dy` px down (at `speed` px/ms) closes it. */
export function shouldCloseSheet(dy: number, speed = 0): boolean {
  return settles(dy, speed);
}

/** Whether releasing after dragging up `-dy` px (at `speed` px/ms, negative = up) opens the sheet. */
export function shouldOpenSheet(dy: number, speed = 0): boolean {
  return settles(-dy, -speed);
}

/** Upward travel in px before a drag on the tab bar counts as a swipe rather than a tap. */
export const SHEET_LIFT_SLOP = 8;

/** Whether a drag of `dx`/`dy` px on the tab bar is a vertical swipe up (not a tap or a sideways drag). */
export function startsSheetLift(dx: number, dy: number): boolean {
  return -dy >= SHEET_LIFT_SLOP && -dy >= Math.abs(dx) * 1.5;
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

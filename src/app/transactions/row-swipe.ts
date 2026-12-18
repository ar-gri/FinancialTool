/** Horizontal travel in px at which a row swipe triggers its action when the finger lifts. */
export const ROW_SWIPE_THRESHOLD = 88;
/** The row follows the finger up to this many px; beyond it the drag stops. */
export const ROW_SWIPE_MAX = 140;
/** How long a finger must rest on a row to open its menu. */
export const LONG_PRESS_MS = 500;
/** Movement in px that turns a press into a drag, so it no longer counts as a long press. */
export const PRESS_SLOP = 10;

export type RowSwipeAction = 'delete' | 'category';

/**
 * The action a swipe by `dx` px stands for: left deletes and right changes the category, or the
 * other way round when `swapped`. Rows from the bank cannot be deleted, so for them the delete
 * direction has no action (`null`) and only the category direction works.
 */
export function rowSwipeAction(
  dx: number,
  swapped: boolean,
  deletable: boolean,
): RowSwipeAction | null {
  if (dx === 0) return null;
  const left = dx < 0;
  const action: RowSwipeAction = left !== swapped ? 'delete' : 'category';
  return action === 'delete' && !deletable ? null : action;
}

/** Whether a drag is mostly horizontal, so it is a swipe and not scrolling. */
export function isHorizontalDrag(dx: number, dy: number): boolean {
  return Math.abs(dx) >= PRESS_SLOP && Math.abs(dx) >= Math.abs(dy) * 1.5;
}

/** The offset the row shows for a finger moved by `dx`: follows the finger, resists where no action exists. */
export function rowSwipeOffset(dx: number, swapped: boolean, deletable: boolean): number {
  const factor = rowSwipeAction(dx, swapped, deletable) === null ? 0.25 : 1;
  return Math.max(-ROW_SWIPE_MAX, Math.min(ROW_SWIPE_MAX, dx * factor));
}

/** Whether the finger has gone far enough for the action to trigger on release. */
export function reachedThreshold(dx: number, swapped: boolean, deletable: boolean): boolean {
  return Math.abs(dx) >= ROW_SWIPE_THRESHOLD && rowSwipeAction(dx, swapped, deletable) !== null;
}

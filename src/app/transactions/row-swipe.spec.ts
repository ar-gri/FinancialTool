import {
  isHorizontalDrag,
  reachedThreshold,
  ROW_SWIPE_MAX,
  ROW_SWIPE_THRESHOLD,
  rowSwipeAction,
  rowSwipeOffset,
} from './row-swipe';

describe('rowSwipeAction', () => {
  it('deletes on a left swipe and changes the category on a right swipe', () => {
    expect(rowSwipeAction(-50, false, true)).toBe('delete');
    expect(rowSwipeAction(50, false, true)).toBe('category');
  });

  it('swaps the directions when asked to', () => {
    expect(rowSwipeAction(-50, true, true)).toBe('category');
    expect(rowSwipeAction(50, true, true)).toBe('delete');
  });

  it('never deletes a bank row, in either setting', () => {
    expect(rowSwipeAction(-50, false, false)).toBeNull();
    expect(rowSwipeAction(50, true, false)).toBeNull();
    expect(rowSwipeAction(50, false, false)).toBe('category');
    expect(rowSwipeAction(-50, true, false)).toBe('category');
  });

  it('has no action without movement', () => {
    expect(rowSwipeAction(0, false, true)).toBeNull();
  });
});

describe('reachedThreshold', () => {
  it('needs the full distance and an action', () => {
    expect(reachedThreshold(-(ROW_SWIPE_THRESHOLD - 1), false, true)).toBe(false);
    expect(reachedThreshold(-ROW_SWIPE_THRESHOLD, false, true)).toBe(true);
    expect(reachedThreshold(-200, false, false)).toBe(false);
  });
});

describe('rowSwipeOffset', () => {
  it('follows the finger up to the maximum and resists where nothing happens', () => {
    expect(rowSwipeOffset(-40, false, true)).toBe(-40);
    expect(rowSwipeOffset(-400, false, true)).toBe(-ROW_SWIPE_MAX);
    expect(rowSwipeOffset(-40, false, false)).toBe(-10);
  });
});

describe('isHorizontalDrag', () => {
  it('tells a swipe from scrolling', () => {
    expect(isHorizontalDrag(30, 5)).toBe(true);
    expect(isHorizontalDrag(30, 30)).toBe(false);
    expect(isHorizontalDrag(4, 0)).toBe(false);
  });
});

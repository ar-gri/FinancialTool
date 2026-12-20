import {
  SHEET_FLICK_MIN_DISTANCE,
  SHEET_FLICK_SPEED,
  SHEET_LIFT_SLOP,
  SHEET_SETTLE_DISTANCE,
  DragSpeed,
  sheetLiftOffset,
  startsSheetLift,
  canStartSwipe,
  sheetDragOffset,
  shouldCloseSheet,
  shouldOpenSheet,
  lockAxis,
  swipeDirection,
  swipeNeighbour,
} from './swipe';

describe('swipeDirection', () => {
  it('maps a swipe to the left to the next view and to the right to the previous', () => {
    expect(swipeDirection(-100, 5)).toBe(1);
    expect(swipeDirection(100, -5)).toBe(-1);
  });

  it('ignores short and mostly vertical gestures', () => {
    expect(swipeDirection(-30, 0)).toBe(0);
    expect(swipeDirection(-80, 80)).toBe(0);
  });
});

describe('lockAxis', () => {
  it('waits until the finger has travelled a little', () => {
    expect(lockAxis(4, 6)).toBeNull();
  });

  it('locks to the first clear direction', () => {
    expect(lockAxis(-40, 5)).toBe('x');
    expect(lockAxis(3, 40)).toBe('y');
    expect(lockAxis(-30, 30)).toBe('y');
  });
});

describe('canStartSwipe', () => {
  it('refuses touches on inputs and horizontal scrollers', () => {
    const main = document.createElement('main');
    const input = document.createElement('input');
    const scroller = document.createElement('div');
    scroller.style.cssText = 'overflow-x:auto;width:50px';
    const inner = document.createElement('div');
    inner.style.width = '500px';
    scroller.append(inner);
    Object.defineProperty(scroller, 'scrollWidth', { value: 500 });
    Object.defineProperty(scroller, 'clientWidth', { value: 50 });
    const plain = document.createElement('p');
    const chart = document.createElement('div');
    chart.setAttribute('data-no-swipe', '');
    const chartChild = document.createElement('span');
    chart.append(chartChild);
    main.append(input, scroller, plain, chart);
    document.body.append(main);
    expect(canStartSwipe(input, main)).toBe(false);
    expect(canStartSwipe(inner, main)).toBe(false);
    expect(canStartSwipe(chartChild, main)).toBe(false);
    expect(canStartSwipe(plain, main)).toBe(true);
    main.remove();
  });
});

describe('canStartSwipe on a modal backdrop', () => {
  it('refuses a touch on the backdrop of a modal dialog', () => {
    const main = document.createElement('main');
    const backdrop = document.createElement('div');
    backdrop.setAttribute('data-no-swipe', '');
    main.append(backdrop);
    document.body.append(main);
    expect(canStartSwipe(backdrop, main)).toBe(false);
    main.remove();
  });
});

describe('sheet drag', () => {
  it('follows the finger down when open and up when closed', () => {
    expect(sheetDragOffset(-20)).toBe(0);
    expect(sheetDragOffset(35)).toBe(35);
    expect(sheetLiftOffset(20)).toBe(0);
    expect(sheetLiftOffset(-35)).toBe(-35);
  });

  it('closes only from the distance on, or on a fast flick', () => {
    expect(shouldCloseSheet(SHEET_SETTLE_DISTANCE - 1)).toBe(false);
    expect(shouldCloseSheet(SHEET_SETTLE_DISTANCE)).toBe(true);
    expect(shouldCloseSheet(SHEET_FLICK_MIN_DISTANCE, SHEET_FLICK_SPEED)).toBe(true);
    expect(shouldCloseSheet(SHEET_FLICK_MIN_DISTANCE, SHEET_FLICK_SPEED - 0.1)).toBe(false);
    expect(shouldCloseSheet(0, 2)).toBe(false);
  });

  it('keeps a fast but tiny finger jitter a tap', () => {
    expect(shouldCloseSheet(SHEET_FLICK_MIN_DISTANCE - 1, 5)).toBe(false);
    expect(shouldOpenSheet(-(SHEET_FLICK_MIN_DISTANCE - 1), -5)).toBe(false);
  });

  it('opens with the same thresholds, upwards', () => {
    expect(shouldOpenSheet(-(SHEET_SETTLE_DISTANCE - 1))).toBe(false);
    expect(shouldOpenSheet(-SHEET_SETTLE_DISTANCE)).toBe(true);
    expect(shouldOpenSheet(-SHEET_FLICK_MIN_DISTANCE, -SHEET_FLICK_SPEED)).toBe(true);
    expect(shouldOpenSheet(-SHEET_FLICK_MIN_DISTANCE, SHEET_FLICK_SPEED)).toBe(false);
    expect(shouldOpenSheet(30, -2)).toBe(false);
  });

  it('treats small or sideways moves on the tab bar as taps', () => {
    expect(startsSheetLift(0, -SHEET_LIFT_SLOP + 1)).toBe(false);
    expect(startsSheetLift(2, -SHEET_LIFT_SLOP)).toBe(true);
    expect(startsSheetLift(0, 40)).toBe(false);
    expect(startsSheetLift(100, -50)).toBe(false);
  });
});

describe('DragSpeed', () => {
  it('measures the last move and forgets a resting finger', () => {
    const speed = new DragSpeed();
    speed.start(100, 0);
    speed.move(60, 40);
    expect(speed.at(50)).toBeCloseTo(-1);
    expect(speed.at(500)).toBe(0);
  });
});

describe('swipeNeighbour', () => {
  it('orders the tabs and stops at both ends', () => {
    expect(swipeNeighbour('overview', 1)).toBe('budgets');
    expect(swipeNeighbour('overview', -1)).toBeUndefined();
    expect(swipeNeighbour('budgets', -1)).toBe('overview');
    expect(swipeNeighbour('transactions', -1)).toBe('budgets');
    expect(swipeNeighbour('transactions', 1)).toBeUndefined();
  });

  it('puts every view behind More after Transactions', () => {
    for (const path of ['rules', 'goals', 'recurring']) {
      expect(swipeNeighbour(path, -1)).toBe('transactions');
      expect(swipeNeighbour(path, 1)).toBeUndefined();
    }
  });
});

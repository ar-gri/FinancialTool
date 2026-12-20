import {
  SHEET_CLOSE_DISTANCE,
  canStartSwipe,
  SHEET_OPEN_DISTANCE,
  sheetDragOffset,
  shouldCloseSheet,
  shouldOpenSheet,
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
  it('only follows the finger downwards', () => {
    expect(sheetDragOffset(-20)).toBe(0);
    expect(sheetDragOffset(35)).toBe(35);
  });

  it('closes only from the threshold on', () => {
    expect(shouldCloseSheet(SHEET_CLOSE_DISTANCE - 1)).toBe(false);
    expect(shouldCloseSheet(SHEET_CLOSE_DISTANCE)).toBe(true);
  });
});

describe('shouldOpenSheet', () => {
  it('opens on a clear swipe up from the threshold on', () => {
    expect(shouldOpenSheet(0, -SHEET_OPEN_DISTANCE + 1)).toBe(false);
    expect(shouldOpenSheet(5, -SHEET_OPEN_DISTANCE)).toBe(true);
  });

  it('ignores taps, downward and sideways drags', () => {
    expect(shouldOpenSheet(0, 0)).toBe(false);
    expect(shouldOpenSheet(0, 80)).toBe(false);
    expect(shouldOpenSheet(100, -50)).toBe(false);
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

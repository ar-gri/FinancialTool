import { canStartSwipe, swipeDirection } from './swipe';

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
    main.append(input, scroller, plain);
    document.body.append(main);
    expect(canStartSwipe(input, main)).toBe(false);
    expect(canStartSwipe(inner, main)).toBe(false);
    expect(canStartSwipe(plain, main)).toBe(true);
    main.remove();
  });

  it('refuses touches on a row that handles its own swipe', () => {
    const main = document.createElement('main');
    const row = document.createElement('div');
    row.setAttribute('data-row-swipe', '');
    const cell = document.createElement('span');
    row.append(cell);
    main.append(row);
    document.body.append(main);
    expect(canStartSwipe(cell, main)).toBe(false);
    main.remove();
  });
});

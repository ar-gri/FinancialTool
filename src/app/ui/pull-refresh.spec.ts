import { canStartPull, isPull, PULL_MAX, pullOffset } from './pull-refresh';

describe('pull-to-refresh helpers', () => {
  it('halves the finger travel and caps the strip', () => {
    expect(pullOffset(-20)).toBe(0);
    expect(pullOffset(80)).toBe(40);
    expect(pullOffset(1000)).toBe(PULL_MAX);
  });

  it('only counts a mostly vertical downward drag as a pull', () => {
    expect(isPull(0, 30)).toBe(true);
    expect(isPull(5, 5)).toBe(false);
    expect(isPull(40, 30)).toBe(false);
    expect(isPull(0, -30)).toBe(false);
  });

  it('refuses pulls that start in a control or a dialog', () => {
    const main = document.createElement('main');
    const input = document.createElement('input');
    const div = document.createElement('div');
    main.append(input, div);
    expect(canStartPull(input, main)).toBe(false);
    expect(canStartPull(div, main)).toBe(true);
  });

  it('does not start a pull inside an inner scroller that is scrolled down', () => {
    const main = document.createElement('main');
    const list = document.createElement('div');
    const row = document.createElement('span');
    list.append(row);
    main.append(list);
    expect(canStartPull(row, main)).toBe(true);
    Object.defineProperty(list, 'scrollTop', { value: 25, configurable: true });
    expect(canStartPull(row, main)).toBe(false);
  });
});

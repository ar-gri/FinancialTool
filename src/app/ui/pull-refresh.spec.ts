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
});

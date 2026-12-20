import { niceScale, nearestIndex, tickIndices } from './line-chart-geometry';

describe('niceScale', () => {
  it('rounds the maximum up to a round step', () => {
    expect(niceScale(240000).max).toBe(300000);
  });

  it('starts at 0 and ends at or above the largest value', () => {
    for (const largest of [1, 7, 99, 1234, 240000, 999999]) {
      const { max, ticks } = niceScale(largest);
      expect(ticks[0]).toBe(0);
      expect(ticks[ticks.length - 1]).toBe(max);
      expect(max).toBeGreaterThanOrEqual(largest);
    }
  });

  it('uses whole steps for a typical budget', () => {
    expect(niceScale(2400).ticks).toEqual([0, 1000, 2000, 3000]);
  });

  it('gives a usable axis when there is no spend', () => {
    expect(niceScale(0)).toEqual({ max: 1, ticks: [0, 1] });
  });
});

describe('tickIndices', () => {
  it('prints at most the limit and starts at the first label', () => {
    const ticks = tickIndices(31);
    expect(ticks[0]).toBe(0);
    expect(ticks.length).toBeLessThanOrEqual(7);
  });

  it('prints every label when there are few', () => {
    expect(tickIndices(3)).toEqual([0, 1, 2]);
  });
});

describe('nearestIndex', () => {
  it('snaps to the closest position and stays in range', () => {
    expect(nearestIndex(0.49, 11)).toBe(5);
    expect(nearestIndex(-1, 11)).toBe(0);
    expect(nearestIndex(2, 11)).toBe(10);
    expect(nearestIndex(0.5, 1)).toBe(0);
  });
});

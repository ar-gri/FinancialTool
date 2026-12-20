/** Step sizes of a y axis as multiples of a power of ten, smallest first. */
const NICE_STEPS = [1, 2, 2.5, 5, 10];

export interface YScale {
  /** Top of the axis: a multiple of the step at or above the largest value. */
  max: number;
  /** Tick values from 0 to `max`. */
  ticks: number[];
}

/** A y axis from 0 up to a round maximum, with about `tickCount` evenly spaced round ticks. */
export function niceScale(largest: number, tickCount = 4): YScale {
  if (largest <= 0) return { max: 1, ticks: [0, 1] };
  const rough = largest / tickCount;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = (NICE_STEPS.find((s) => s * magnitude >= rough) ?? 10) * magnitude;
  const max = step * Math.ceil(largest / step);
  const ticks: number[] = [];
  for (let value = 0; value <= max + step / 2; value += step) ticks.push(value);
  return { max, ticks };
}

/** Indices of the x labels to print: evenly spaced, at most `limit`, always starting at the first. */
export function tickIndices(count: number, limit = 7): number[] {
  const step = Math.max(1, Math.ceil(count / limit));
  return Array.from({ length: Math.ceil(count / step) }, (_, i) => i * step);
}

/** The index of the x position nearest to `fraction` (0 to 1) of the plot width. */
export function nearestIndex(fraction: number, count: number): number {
  if (count <= 1) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(fraction * (count - 1))));
}

import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

export interface ChartSeries {
  id: string;
  label: string;
  /** One value per x label; `null` leaves a gap, so the line stops there. */
  values: readonly (number | null)[];
  /** A dashed line tells the series apart without relying on its colour. */
  dashed?: boolean;
}

const WIDTH = 320;
const HEIGHT = 190;
const PAD = { left: 44, right: 62, top: 10, bottom: 24 };
const TICK_COUNT = 4;
/** Room an end label needs; closer labels are pushed apart so they stay readable. */
const END_LABEL_GAP = 12;
const X_LABEL_EVERY = 5;
/** Smallest axis maximum, so all-zero data still gets a sensible scale instead of a tiny step. */
const MIN_AXIS_MAX = 100;
/** An x label this close to the last one would overprint it, so it is skipped. */
const X_LABEL_MIN_GAP = 2;

/** Rounds `max / TICK_COUNT` up to 1, 2, 5 or 10 times a power of ten, for readable axis steps. */
function niceStep(max: number): number {
  const raw = max / TICK_COUNT;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = [1, 2, 5, 10].find((u) => u * power >= raw) ?? 10;
  return unit * power;
}

interface DrawnSeries {
  series: ChartSeries;
  index: number;
  path: string;
  endLabelY: number;
  endText: string;
}

/**
 * A line chart of up to two series over a shared x axis (for example days of a month). One y axis
 * starting at 0, a recessive grid, a legend plus a value label at the end of each line, and a
 * crosshair with tooltip that follows the pointer or the arrow keys. A visually hidden table holds
 * the same numbers for screen readers. The drawing lives in this component, so feature views never
 * hand-roll SVG.
 */
@Component({
  selector: 'app-line-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './line-chart.html',
  styleUrl: './line-chart.css',
})
export class LineChart {
  readonly series = input.required<readonly ChartSeries[]>();
  /** One label per point on the x axis, for example the day numbers. */
  readonly labels = input.required<readonly string[]>();
  readonly ariaLabel = input.required<string>();
  /** Turns a value into text for the axis, the end labels, the tooltip and the table. */
  readonly valueFormat = input<(value: number) => string>((value) => String(value));

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  protected readonly plotLeft = PAD.left;
  protected readonly plotRight = WIDTH - PAD.right;
  protected readonly plotBottom = HEIGHT - PAD.bottom;
  /** Index of the point under the pointer or the keyboard cursor. */
  protected readonly active = signal<number | null>(null);

  private readonly maxValue = computed(() => {
    const values = this.series().flatMap((s) => s.values.filter((v): v is number => v !== null));
    return Math.max(MIN_AXIS_MAX, ...values);
  });
  private readonly step = computed(() => niceStep(this.maxValue()));
  private readonly top = computed(() => this.step() * TICK_COUNT);

  protected readonly ticks = computed(() =>
    Array.from({ length: TICK_COUNT + 1 }, (_, i) => {
      const value = i * this.step();
      return { y: this.yOf(value), text: this.valueFormat()(value) };
    }),
  );

  protected readonly xLabels = computed(() => {
    const last = this.labels().length - 1;
    return this.labels()
      .map((text, index) => ({ text, index, x: this.xOf(index) }))
      .filter(({ index }) => index === 0 || (index + 1) % X_LABEL_EVERY === 0 || index === last)
      .filter(({ index }) => index === 0 || index === last || last - index >= X_LABEL_MIN_GAP);
  });

  protected readonly drawn = computed((): DrawnSeries[] => {
    const lines = this.series().map((series, index) => {
      const last = series.values.reduce<number | null>((end, v) => v ?? end, null);
      const endY = last === null ? 0 : this.yOf(last);
      return {
        series,
        index,
        path: this.pathOf(series.values),
        endLabelY: endY,
        endText: last === null ? '' : this.valueFormat()(last),
      };
    });
    // Keep two end labels from overprinting when the lines finish close together.
    const [first, second] = lines;
    if (first && second && Math.abs(first.endLabelY - second.endLabelY) < END_LABEL_GAP) {
      const lower = first.endLabelY >= second.endLabelY ? first : second;
      const upper = lower === first ? second : first;
      lower.endLabelY = upper.endLabelY + END_LABEL_GAP;
    }
    return lines;
  });

  protected readonly crosshair = computed(() => {
    const index = this.active();
    if (index === null) return null;
    const x = this.xOf(index);
    return {
      x,
      label: this.labels()[index],
      rows: this.series().map((s, seriesIndex) => {
        const value = s.values[index] ?? null;
        return {
          seriesIndex,
          label: s.label,
          text: value === null ? '–' : this.valueFormat()(value),
          y: value === null ? null : this.yOf(value),
        };
      }),
      leftPercent: (x / WIDTH) * 100,
      alignRight: x > WIDTH / 2,
    };
  });

  protected formatCell(value: number | null | undefined): string {
    return value == null ? '' : this.valueFormat()(value);
  }

  protected onPointer(event: PointerEvent): void {
    const box = (event.currentTarget as Element).getBoundingClientRect();
    if (box.width === 0) return;
    const x = ((event.clientX - box.left) / box.width) * WIDTH;
    this.moveTo(Math.round(((x - PAD.left) / this.plotWidth()) * (this.labels().length - 1)));
  }

  protected onKey(event: KeyboardEvent): void {
    const last = this.labels().length - 1;
    const current = this.active();
    const moves: Record<string, number | undefined> = {
      ArrowRight: current === null ? 0 : current + 1,
      ArrowLeft: current === null ? last : current - 1,
      Home: 0,
      End: last,
    };
    const target = moves[event.key];
    if (target === undefined) {
      if (event.key === 'Escape') this.active.set(null);
      return;
    }
    event.preventDefault();
    this.moveTo(target);
  }

  protected clear(): void {
    this.active.set(null);
  }

  private moveTo(index: number): void {
    this.active.set(Math.min(Math.max(index, 0), this.labels().length - 1));
  }

  private plotWidth(): number {
    return WIDTH - PAD.left - PAD.right;
  }

  private xOf(index: number): number {
    const last = Math.max(1, this.labels().length - 1);
    return PAD.left + (index / last) * this.plotWidth();
  }

  private yOf(value: number): number {
    const plotHeight = HEIGHT - PAD.top - PAD.bottom;
    return PAD.top + plotHeight - (value / this.top()) * plotHeight;
  }

  /** One `M`/`L` path; a `null` value starts a new segment so gaps stay gaps. */
  private pathOf(values: readonly (number | null)[]): string {
    let path = '';
    let penDown = false;
    values.forEach((value, index) => {
      if (value === null) {
        penDown = false;
        return;
      }
      path += `${penDown ? 'L' : 'M'}${this.xOf(index).toFixed(1)} ${this.yOf(value).toFixed(1)}`;
      penDown = true;
    });
    return path;
  }
}

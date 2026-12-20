import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { nearestIndex, niceScale, tickIndices } from './line-chart-geometry';

export interface LineChartSeries {
  /** Stable identity, so a series keeps its colour when others come and go. */
  id: string;
  label: string;
  /** One value per x position; `null` leaves a gap, for example days that have not happened yet. */
  values: readonly (number | null)[];
  /** Dashed lines read as a projection; the solid one is what happened. */
  dashed?: boolean;
  /** Any CSS colour; defaults to the chart colour of the series' position. */
  color?: string;
}

/** Drawing space in viewBox units; the SVG scales to its container. */
const WIDTH = 640;
const HEIGHT = 260;
const MARGIN = { top: 14, right: 72, bottom: 28, left: 64 };
const PLOT_WIDTH = WIDTH - MARGIN.left - MARGIN.right;
const PLOT_HEIGHT = HEIGHT - MARGIN.top - MARGIN.bottom;
/** End labels closer than this (viewBox units) would overprint, so the later one is left to the legend. */
const LABEL_CLEARANCE = 14;
/** The tooltip sits left of the crosshair past this share of the width, so it stays inside the chart. */
const FLIP_AT_PERCENT = 55;

interface EndLabel {
  x: number;
  y: number;
  text: string;
}

/**
 * A line chart for a few series over the same x positions (days, months). Hover, touch or the arrow
 * keys move a crosshair with a tooltip listing every series at that x; a visually hidden table
 * carries the same numbers for screen readers. Values are plain numbers: `formatValue` turns them
 * into text (for money pass `(c) => money.transform(c)`). Colours come from the `--chart-series-N`
 * custom properties, so they follow the theme.
 */
@Component({
  selector: 'app-line-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './line-chart.html',
  styleUrl: './line-chart.css',
  host: { '[attr.data-testid]': 'testId()' },
})
export class LineChart {
  readonly series = input.required<readonly LineChartSeries[]>();
  /** One label per x position, for the axis, the tooltip and the table. */
  readonly xLabels = input.required<readonly string[]>();
  /** Accessible name of the chart. */
  readonly label = input.required<string>();
  /** Heading of the x column in the table, for example "Day". */
  readonly xTitle = input('');
  readonly formatValue = input<(value: number) => string>((value) => String(value));
  readonly testId = input<string | null>(null);

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  protected readonly plot = { ...MARGIN, width: PLOT_WIDTH, height: PLOT_HEIGHT };
  protected readonly activeIndex = signal<number | null>(null);

  private readonly count = computed(() => this.xLabels().length);
  private readonly scale = computed(() =>
    niceScale(Math.max(0, ...this.series().flatMap((s) => s.values.filter((v) => v !== null)))),
  );

  private xAt(index: number): number {
    const last = this.count() - 1;
    return MARGIN.left + (last <= 0 ? PLOT_WIDTH / 2 : (index / last) * PLOT_WIDTH);
  }

  private yAt(value: number): number {
    return MARGIN.top + PLOT_HEIGHT - (value / this.scale().max) * PLOT_HEIGHT;
  }

  protected readonly yTicks = computed(() =>
    this.scale().ticks.map((value) => ({ y: this.yAt(value), text: this.formatValue()(value) })),
  );

  protected readonly xTicks = computed(() =>
    tickIndices(this.count()).map((i) => ({ x: this.xAt(i), text: this.xLabels()[i] })),
  );

  protected readonly lines = computed(() => {
    const format = this.formatValue();
    const taken: EndLabel[] = [];
    return this.series().map((s, i) => {
      let path = '';
      let end: EndLabel | null = null;
      s.values.forEach((value, index) => {
        if (value === null) return;
        const x = this.xAt(index);
        const y = this.yAt(value);
        const command = path === '' || s.values[index - 1] === null ? 'M' : 'L';
        path += `${command}${x.toFixed(1)} ${y.toFixed(1)}`;
        end = { x, y, text: format(value) };
      });
      const last = end as EndLabel | null;
      const overlaps = (t: EndLabel) =>
        last !== null &&
        Math.abs(t.y - last.y) < LABEL_CLEARANCE &&
        Math.abs(t.x - last.x) < MARGIN.right;
      const endLabel = last && !taken.some(overlaps) ? last : null;
      if (endLabel) taken.push(endLabel);
      return {
        id: s.id,
        label: s.label,
        dashed: s.dashed ?? false,
        color: s.color ?? `var(--chart-series-${i + 1}, var(--color-accent))`,
        path,
        endLabel,
      };
    });
  });

  /** What the tooltip and the crosshair show for the active x; `null` while nothing is hovered or focused. */
  protected readonly readout = computed(() => {
    const index = this.activeIndex();
    if (index === null || index >= this.count()) return null;
    const format = this.formatValue();
    const x = this.xAt(index);
    const percent = (x / WIDTH) * 100;
    const lines = this.lines();
    return {
      x,
      percent,
      flip: percent > FLIP_AT_PERCENT,
      label: this.xLabels()[index],
      rows: this.series().map((s, i) => {
        const value = s.values[index] ?? null;
        return {
          id: s.id,
          label: s.label,
          dashed: s.dashed ?? false,
          color: lines[i].color,
          text: value === null ? '–' : format(value),
          dot: value === null ? null : { x, y: this.yAt(value) },
        };
      }),
    };
  });

  protected readonly tableRows = computed(() => {
    const format = this.formatValue();
    return this.xLabels().map((label, index) => ({
      label,
      cells: this.series().map((s) => {
        const value = s.values[index] ?? null;
        return value === null ? '–' : format(value);
      }),
    }));
  });

  /** Spoken by the live region as the keyboard moves the readout, since the tooltip itself is not announced. */
  protected readonly announcement = computed(() => {
    const r = this.readout();
    return r ? `${r.label}: ${r.rows.map((row) => `${row.label} ${row.text}`).join(', ')}` : '';
  });

  protected onPointer(event: Event): void {
    const { clientX } = event as PointerEvent;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (box.width === 0) return;
    const x = ((clientX - box.left) / box.width) * WIDTH;
    this.activeIndex.set(nearestIndex((x - MARGIN.left) / PLOT_WIDTH, this.count()));
  }

  /** Touch keeps the readout after the finger lifts; a mouse leaving the chart clears it. */
  protected onPointerLeave(event: Event): void {
    if ((event as PointerEvent).pointerType !== 'touch') this.activeIndex.set(null);
  }

  protected onFocus(): void {
    if (this.activeIndex() === null) this.activeIndex.set(this.lastIndexWithData());
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.activeIndex.set(null);
      return;
    }
    const last = this.count() - 1;
    const current = this.activeIndex() ?? this.lastIndexWithData();
    const target = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: last }[
      event.key as string
    ];
    if (target === undefined) return;
    event.preventDefault();
    this.activeIndex.set(Math.min(last, Math.max(0, target)));
  }

  private lastIndexWithData(): number {
    let last = 0;
    for (const s of this.series()) {
      s.values.forEach((value, index) => {
        if (value !== null) last = Math.max(last, index);
      });
    }
    return last;
  }
}

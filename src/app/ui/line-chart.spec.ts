import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LineChart, LineChartSeries } from './line-chart';

const SERIES: LineChartSeries[] = [
  { id: 'expected', label: 'Expected', values: [10, 20, 30, 40], dashed: true },
  { id: 'actual', label: 'Actual', values: [12, 18, null, null] },
];

@Component({
  imports: [LineChart],
  template: `
    <app-line-chart
      testId="chart"
      label="Spent per day"
      xTitle="Day"
      [series]="series"
      [xLabels]="['1', '2', '3', '4']"
      [formatValue]="format"
    />
  `,
})
class Host {
  series = SERIES;
  format = (value: number) => `${value} €`;
}

describe('LineChart', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const plot = el.querySelector<HTMLElement>('[data-testid=chart-plot]')!;
    return { fixture, el, plot };
  }

  const key = (plot: HTMLElement, name: string) =>
    plot.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));

  it('draws one line per series, the dashed one marked, and a legend entry for each', async () => {
    const { el } = await render();
    const lines = el.querySelectorAll('[data-testid=chart-line]');
    expect(lines).toHaveLength(2);
    expect(lines[0].getAttribute('stroke-dasharray')).not.toBeNull();
    expect(lines[1].getAttribute('stroke-dasharray')).toBeNull();
    expect(el.querySelectorAll('[data-testid=chart-legend-item]')).toHaveLength(2);
    expect(el.querySelector('app-line-chart')!.getAttribute('data-testid')).toBe('chart');
  });

  it('stops a line where its values end', async () => {
    const { el } = await render();
    const actual = el.querySelector('[data-series=actual]')!.getAttribute('d')!;
    expect(actual.match(/[ML]/g)).toHaveLength(2);
  });

  it('labels the end of each line with its last value', async () => {
    const { el } = await render();
    const labels = [...el.querySelectorAll('.end-label')].map((l) => l.textContent!.trim());
    expect(labels).toEqual(['40 €', '18 €']);
  });

  it('carries every value in a hidden table', async () => {
    const { el } = await render();
    const rows = [...el.querySelectorAll('[data-testid=chart-table] tbody tr')];
    expect(rows).toHaveLength(4);
    const cells = (row: Element) => [...row.children].map((c) => c.textContent!.trim());
    expect(cells(rows[1])).toEqual(['2', '20 €', '18 €']);
    expect(cells(rows[3])).toEqual(['4', '40 €', '–']);
    expect(el.querySelector('thead')!.textContent).toContain('Day');
  });

  it('shows a crosshair and a tooltip with every series when focused, at the last day with data', async () => {
    const { fixture, el, plot } = await render();
    expect(el.querySelector('[data-testid=chart-tooltip]')).toBeNull();
    plot.dispatchEvent(new FocusEvent('focus'));
    await fixture.whenStable();
    const tooltip = el.querySelector('[data-testid=chart-tooltip]')!;
    expect(tooltip.textContent).toContain('4');
    expect(tooltip.textContent).toContain('40 €');
    expect(tooltip.textContent).toContain('Actual');
    expect(el.querySelector('[data-testid=chart-crosshair]')).not.toBeNull();
  });

  it('moves with the arrow keys, stays in range and clears on Escape', async () => {
    const { fixture, el, plot } = await render();
    plot.dispatchEvent(new FocusEvent('focus'));
    key(plot, 'Home');
    await fixture.whenStable();
    expect(el.querySelector('[data-testid=chart-tooltip]')!.textContent).toContain('10 €');
    key(plot, 'ArrowLeft');
    await fixture.whenStable();
    expect(el.querySelector('[data-testid=chart-tooltip]')!.textContent).toContain('10 €');
    key(plot, 'ArrowRight');
    await fixture.whenStable();
    expect(el.querySelector('[data-testid=chart-tooltip]')!.textContent).toContain('20 €');
    key(plot, 'Escape');
    await fixture.whenStable();
    expect(el.querySelector('[data-testid=chart-tooltip]')).toBeNull();
  });

  it('snaps the crosshair to the nearest x under the pointer', async () => {
    const { fixture, el, plot } = await render();
    plot.getBoundingClientRect = () => ({ left: 0, width: 640 }) as DOMRect;
    // Plot spans x 64..568 in a 640 wide viewBox: the second of four positions sits at 232.
    plot.dispatchEvent(new MouseEvent('pointermove', { clientX: 240, bubbles: true }));
    await fixture.whenStable();
    expect(el.querySelector('[data-testid=chart-tooltip]')!.textContent).toContain('20 €');
    plot.dispatchEvent(new MouseEvent('pointerleave'));
    await fixture.whenStable();
    expect(el.querySelector('[data-testid=chart-tooltip]')).toBeNull();
  });

  it('announces the active point in a polite live region', async () => {
    const { fixture, el, plot } = await render();
    const live = el.querySelector('[data-testid=chart-live]')!;
    expect(live.getAttribute('aria-live')).toBe('polite');
    plot.dispatchEvent(new FocusEvent('focus'));
    key(plot, 'Home');
    await fixture.whenStable();
    expect(live.textContent).toBe('1: Expected 10 €, Actual 12 €');
  });

  it('shows a dash for a series without a value at the active x', async () => {
    const { fixture, el, plot } = await render();
    plot.dispatchEvent(new FocusEvent('focus'));
    await fixture.whenStable();
    expect(el.querySelector('[data-testid=chart-tooltip]')!.textContent).toContain('–');
  });
});

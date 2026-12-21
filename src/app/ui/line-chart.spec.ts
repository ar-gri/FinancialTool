import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChartSeries, LineChart } from './line-chart';

@Component({
  imports: [LineChart],
  template: `<app-line-chart
    [series]="series"
    [labels]="labels"
    ariaLabel="Spend per day"
    [valueFormat]="format"
  />`,
})
class Host {
  labels = ['1', '2', '3', '4'];
  series: ChartSeries[] = [
    { id: 'actual', label: 'Actual', values: [10, 20, null, null] },
    { id: 'expected', label: 'Expected', values: [15, 30, 45, 60], dashed: true },
  ];
  format = (value: number) => `${value} EUR`;
}

function render() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const el: HTMLElement = fixture.nativeElement;
  return { fixture, el, plot: el.querySelector<HTMLElement>('[data-testid="line-chart-plot"]')! };
}

describe('LineChart', () => {
  it('draws one path per series and dashes only the marked one', () => {
    const { el } = render();
    const paths = el.querySelectorAll('path.line');
    expect(paths).toHaveLength(2);
    expect(paths[0].getAttribute('stroke-dasharray')).toBeNull();
    expect(paths[1].getAttribute('stroke-dasharray')).not.toBeNull();
  });

  it('stops the line where values are null', () => {
    const { el } = render();
    const path = el.querySelector('path.line')!.getAttribute('d')!;
    expect(path.match(/L/g)).toHaveLength(1);
    expect(path.match(/M/g)).toHaveLength(1);
  });

  it('puts every value in a hidden table for assistive technology', () => {
    const { el } = render();
    const rows = el.querySelectorAll('[data-testid="line-chart-table"] tbody tr');
    expect(rows).toHaveLength(4);
    expect(rows[1].textContent).toContain('20 EUR');
    expect(rows[1].textContent).toContain('30 EUR');
  });

  // A table ignores width/height/overflow, so hiding the table itself left it full size and
  // stretched the page: the overview could be dragged and overlays looked zoomed (#110).
  it('hides the table through a block wrapper, not on the table itself', () => {
    const { el } = render();
    const table = el.querySelector('[data-testid="line-chart-table"]')!;
    expect(table.classList.contains('visually-hidden')).toBe(false);
    expect(table.parentElement!.tagName).toBe('DIV');
    expect(table.parentElement!.classList.contains('visually-hidden')).toBe(true);
  });

  it('starts the y axis at zero', () => {
    const { el } = render();
    expect(el.querySelector('text.axis-text')!.textContent!.trim()).toBe('0 EUR');
  });

  it('gives the plot an accessible name and no keyboard stop', () => {
    const { plot } = render();
    expect(plot.getAttribute('aria-label')).toBe('Spend per day');
    expect(plot.hasAttribute('tabindex')).toBe(false);
  });

  it('shows no crosshair or tooltip on pointer or key input', () => {
    const { fixture, el, plot } = render();
    plot.dispatchEvent(new PointerEvent('pointermove', { clientX: 100, bubbles: true }));
    plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(el.querySelector('.crosshair, .marker, .tooltip')).toBeNull();
  });

  it('lets the page swipe over the chart', () => {
    const { el } = render();
    expect(el.querySelector('[data-no-swipe]')).toBeNull();
  });

  it('shows the legend and an end label per series', () => {
    const { el } = render();
    expect(el.querySelectorAll('.legend-item')).toHaveLength(2);
    expect(el.querySelectorAll('.end-label')).toHaveLength(2);
  });

  it('keeps a readable scale when every value is zero', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.series = [{ id: 'a', label: 'A', values: [0, 0, 0, 0] }];
    fixture.detectChanges();
    const ticks = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('text.axis-text'),
    )
      .map((t) => t.textContent!.trim())
      .filter((text) => text.endsWith('EUR'));
    expect(new Set(ticks).size).toBe(ticks.length);
  });
});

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

  it('starts the y axis at zero', () => {
    const { el } = render();
    expect(el.querySelector('text.axis-text')!.textContent!.trim()).toBe('0 EUR');
  });

  it('shows a tooltip for the point the arrow keys select', () => {
    const { fixture, el, plot } = render();
    plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    const tooltip = el.querySelector('[data-testid="line-chart-tooltip"]')!;
    expect(tooltip.textContent).toContain('2');
    expect(tooltip.textContent).toContain('Actual: 20 EUR');
    expect(tooltip.textContent).toContain('Expected: 30 EUR');
  });

  it('shows a dash for a series without a value at that point and hides on Escape', () => {
    const { fixture, el, plot } = render();
    plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="line-chart-tooltip"]')!.textContent).toContain(
      'Actual: –',
    );
    plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="line-chart-tooltip"]')).toBeNull();
  });

  it('gives the plot an accessible name and keyboard focus', () => {
    const { plot } = render();
    expect(plot.getAttribute('aria-label')).toBe('Spend per day');
    expect(plot.tabIndex).toBe(0);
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

  it('announces the tooltip through a polite live region', () => {
    const { el } = render();
    expect(el.querySelector('[aria-live="polite"]')).not.toBeNull();
  });
});

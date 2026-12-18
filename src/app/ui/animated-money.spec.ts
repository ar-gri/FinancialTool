import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AnimatedMoney, COUNT_MS } from './animated-money';

@Component({
  imports: [AnimatedMoney],
  template: `<b appAnimatedMoney [cents]="cents()" [better]="better()" data-testid="v"></b>`,
})
class Host {
  readonly cents = signal(10000);
  readonly better = signal<'up' | 'down'>('down');
}

function setup(reduce: boolean) {
  vi.useFakeTimers({
    toFake: [
      'setTimeout',
      'clearTimeout',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'performance',
    ],
  });
  vi.stubGlobal('matchMedia', () => ({ matches: reduce }));
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const el = fixture.nativeElement.querySelector('b') as HTMLElement;
  const advance = (ms: number) => {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  };
  return { fixture, el, advance };
}

describe('AnimatedMoney', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the first value at once', () => {
    const { el } = setup(false);
    expect(el.textContent).toContain('100');
    expect(el.className).not.toContain('flash');
  });

  it('counts to the new value over about 400 ms and flashes worse when spending rises', () => {
    const { fixture, el, advance } = setup(false);
    fixture.componentInstance.cents.set(20000);
    fixture.detectChanges();
    advance(200);
    const mid = parseFloat((el.textContent ?? '').replace(/\./g, '').replace(',', '.'));
    expect(mid).toBeGreaterThan(100);
    expect(mid).toBeLessThan(200);
    expect(el.classList).toContain('flash-worse');
    advance(COUNT_MS);
    expect(el.textContent).toContain('200');
  });

  it('flashes better when spending drops', () => {
    const { fixture, el } = setup(false);
    fixture.componentInstance.cents.set(5000);
    fixture.detectChanges();
    expect(el.classList).toContain('flash-better');
  });

  it('jumps instantly under reduced motion', () => {
    const { fixture, el } = setup(true);
    fixture.componentInstance.cents.set(20000);
    fixture.detectChanges();
    expect(el.textContent).toContain('200');
  });
});

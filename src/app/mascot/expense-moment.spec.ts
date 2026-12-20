import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ExpenseMoment, MOMENT_MS } from './expense-moment';
import { GameEvents } from './game-events';

function setup(reduce = false) {
  vi.stubGlobal('matchMedia', () => ({ matches: reduce }));
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.dataset['category'] = 'food';
  document.body.append(bar);
  const fixture = TestBed.createComponent(ExpenseMoment);
  fixture.detectChanges();
  return { fixture, bar, events: TestBed.inject(GameEvents) };
}

describe('ExpenseMoment', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('pulses the bar, then ends within a second', () => {
    const { fixture, bar, events } = setup();
    events.emit('expense-added', undefined, { categoryId: 'food' });
    fixture.detectChanges();
    expect(bar.classList.contains('moment-pulse')).toBe(true);
    expect(MOMENT_MS).toBeLessThan(1000);
    vi.advanceTimersByTime(MOMENT_MS);
    expect(bar.classList.contains('moment-pulse')).toBe(false);
  });

  it('skips the bar pulse with reduced motion', () => {
    const { fixture, bar, events } = setup(true);
    events.emit('expense-added', undefined, { categoryId: 'food' });
    fixture.detectChanges();
    expect(bar.classList.contains('moment-pulse')).toBe(false);
  });

  it('ends early on navigation', async () => {
    const { fixture, bar, events } = setup();
    events.emit('expense-added', undefined, { categoryId: 'food' });
    fixture.detectChanges();
    vi.useRealTimers();
    await TestBed.inject(Router).navigateByUrl('/budgets');
    expect(bar.classList.contains('moment-pulse')).toBe(false);
  });
});

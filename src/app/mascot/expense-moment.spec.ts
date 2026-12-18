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
  const add = document.createElement('button');
  add.dataset['testid'] = 'add-expense';
  add.getBoundingClientRect = () => ({ left: 100, top: 50, width: 80, height: 30 }) as DOMRect;
  document.body.append(add);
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

  it('floats the XP and pulses the bar, then ends within a second', () => {
    const { fixture, bar, events } = setup();
    events.emit('expense-added', undefined, { xp: 5, categoryId: 'food' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('+5 XP');
    expect(bar.classList.contains('moment-pulse')).toBe(true);
    expect(MOMENT_MS).toBeLessThan(1000);
    vi.advanceTimersByTime(MOMENT_MS);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('XP');
    expect(bar.classList.contains('moment-pulse')).toBe(false);
  });

  it('shows no float without XP', () => {
    const { fixture, events } = setup();
    events.emit('expense-added', undefined, { xp: 0, categoryId: 'food' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('XP');
  });

  it('keeps the label but skips the bar pulse with reduced motion', () => {
    const { fixture, bar, events } = setup(true);
    events.emit('expense-added', undefined, { xp: 5, categoryId: 'food' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('+5 XP');
    expect(bar.classList.contains('moment-pulse')).toBe(false);
  });

  it('ends early on navigation', async () => {
    const { fixture, bar, events } = setup();
    events.emit('expense-added', undefined, { xp: 5, categoryId: 'food' });
    fixture.detectChanges();
    vi.useRealTimers();
    await TestBed.inject(Router).navigateByUrl('/budgets');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('XP');
    expect(bar.classList.contains('moment-pulse')).toBe(false);
  });
});

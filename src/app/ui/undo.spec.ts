import { TestBed } from '@angular/core/testing';
import { Reversible } from '../data/store';
import { Undo, UNDO_MS } from './undo';

describe('Undo', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const change = (count: number) => {
    const undo = vi.fn();
    return { undo, change: { count, undo } as Reversible };
  };

  it('runs the undo once and hides the offer', () => {
    const service = TestBed.inject(Undo);
    const { undo, change: c } = change(2);
    service.afterDelete(c);
    expect(service.current()!.message).toBe('2 transactions deleted.');
    service.run();
    service.run();
    expect(undo).toHaveBeenCalledTimes(1);
    expect(service.current()).toBeNull();
  });

  it('hides the offer after a few seconds without undoing', () => {
    const service = TestBed.inject(Undo);
    const { undo, change: c } = change(1);
    service.afterRecategorize(c);
    vi.advanceTimersByTime(UNDO_MS - 1);
    expect(service.current()).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(service.current()).toBeNull();
    expect(undo).not.toHaveBeenCalled();
  });

  it('lets a newer action replace the offer and restart the timer', () => {
    const service = TestBed.inject(Undo);
    service.afterDelete(change(1).change);
    vi.advanceTimersByTime(UNDO_MS - 1000);
    service.afterRuleApplied(change(3).change);
    vi.advanceTimersByTime(UNDO_MS - 1);
    expect(service.current()!.message).toBe('3 transactions updated.');
  });

  it('offers nothing when the action changed nothing', () => {
    const service = TestBed.inject(Undo);
    service.afterDelete(null);
    expect(service.current()).toBeNull();
  });
});

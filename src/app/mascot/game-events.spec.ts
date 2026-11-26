import { TestBed } from '@angular/core/testing';
import { GameEvents } from './game-events';

describe('GameEvents', () => {
  it('starts without an event', () => {
    expect(TestBed.inject(GameEvents).latest()).toBeNull();
  });

  it('gives two events of the same kind different sequence numbers', () => {
    const events = TestBed.inject(GameEvents);
    events.emit('expense-added');
    const first = events.latest();
    events.emit('expense-added');
    expect(events.latest()).not.toBe(first);
    expect(events.latest()!.seq).toBe(first!.seq + 1);
  });
});

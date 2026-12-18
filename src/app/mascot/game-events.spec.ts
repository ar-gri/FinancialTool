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

describe('GameEvents celebrations', () => {
  it('queues celebrations, biggest first, and plays them one after another', () => {
    const events = TestBed.inject(GameEvents);
    events.celebrate([
      { kind: 'item', badge: '★' },
      { kind: 'quest', badge: '+50 XP' },
      { kind: 'boss-defeated', badge: '勝' },
      { kind: 'boss-escaped', badge: '逃' },
      { kind: 'level-up', badge: '5' },
    ]);
    expect(events.celebration()?.kind).toBe('boss-defeated');
    expect(events.waiting()).toBe(4);
    events.dismissCelebration();
    expect(events.celebration()?.kind).toBe('level-up');
    events.dismissCelebration();
    expect(events.celebration()?.kind).toBe('boss-escaped');
    events.dismissCelebration();
    events.dismissCelebration();
    expect(events.celebration()?.kind).toBe('item');
    events.dismissCelebration();
    expect(events.celebration()).toBeNull();
    events.dismissCelebration();
    expect(events.celebration()).toBeNull();
  });

  it('ignores an empty batch', () => {
    const events = TestBed.inject(GameEvents);
    events.celebrate([]);
    expect(events.celebration()).toBeNull();
  });
});

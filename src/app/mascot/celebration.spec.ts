import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { STORAGE } from '../data/storage';
import { CELEBRATION_DURATION_MS, CelebrationOverlay } from './celebration';
import { GameEvents } from './game-events';

describe('CelebrationOverlay', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: STORAGE,
          useValue: { load: () => Promise.resolve(null), save: () => Promise.resolve() },
        },
        { provide: CELEBRATION_DURATION_MS, useValue: 1000 },
      ],
    });
    const fixture = TestBed.createComponent(CelebrationOverlay);
    const events = TestBed.inject(GameEvents);
    const el = fixture.nativeElement as HTMLElement;
    const shown = () => el.querySelector('[data-testid="celebration"]');
    return { fixture, events, el, shown };
  }

  afterEach(() => vi.useRealTimers());

  it('shows nothing without a celebration', async () => {
    const { fixture, shown } = setup();
    await fixture.whenStable();
    expect(shown()).toBeNull();
  });

  it('shows the headline, badge and name, and closes on tap', async () => {
    const { fixture, events, el, shown } = setup();
    events.celebrate([{ kind: 'quest', badge: '+50 XP', detail: 'Five in a row' }]);
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="celebration-headline"]')?.textContent).toContain(
      'Quest done!',
    );
    expect(el.querySelector('[data-testid="celebration-badge"]')?.textContent).toBe('+50 XP');
    expect(el.querySelector('[data-testid="celebration-detail"]')?.textContent).toBe(
      'Five in a row',
    );
    (shown() as HTMLElement).click();
    await fixture.whenStable();
    expect(shown()).toBeNull();
  });

  it('plays several one after another and closes each on its own', async () => {
    vi.useFakeTimers();
    const { fixture, events, el, shown } = setup();
    events.celebrate([
      { kind: 'level-up', badge: '5' },
      { kind: 'item', badge: '★', detail: 'Crown' },
    ]);
    fixture.detectChanges();
    expect(shown()?.getAttribute('data-kind')).toBe('level-up');
    expect(el.querySelector('.hint')?.textContent).toContain('1 more');
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(shown()?.getAttribute('data-kind')).toBe('item');
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(shown()).toBeNull();
  });

  it('closes on Escape', async () => {
    const { fixture, events, shown } = setup();
    events.celebrate([{ kind: 'level-up', badge: '2' }]);
    await fixture.whenStable();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(shown()).toBeNull();
  });
});

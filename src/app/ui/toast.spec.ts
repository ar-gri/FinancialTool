import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { CHEER_DURATION_MS, GameEvents } from '../mascot/game-events';
import { Toast } from './toast';

describe('Toast', () => {
  it('shows the text of a game event and hides it again', async () => {
    TestBed.overrideProvider(CHEER_DURATION_MS, { useValue: 30 });
    const fixture = TestBed.createComponent(Toast);
    const el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="toast"]')).toBeNull();

    TestBed.inject(GameEvents).emit('game-update', '+10 XP');
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="toast"]')?.textContent).toContain('+10 XP');

    await new Promise((resolve) => setTimeout(resolve, 60));
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="toast"]')).toBeNull();
  });
});

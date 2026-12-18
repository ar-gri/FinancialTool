import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { BACK_BUTTON } from './back-button';
import { BackNavigation, EXIT_WINDOW_MS } from './back-navigation';

describe('BackNavigation', () => {
  let press: () => void;
  const exitApp = vi.fn();
  let nav: BackNavigation;
  let router: Router;
  let sheetOpen: boolean;
  let host: HTMLElement;

  function configure(): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'overview', children: [] },
          { path: 'budgets', children: [] },
          { path: 'rules', children: [] },
        ]),
        { provide: BACK_BUTTON, useValue: { onPressed: (h: () => void) => (press = h), exitApp } },
      ],
    });
    router = TestBed.inject(Router);
    nav = TestBed.inject(BackNavigation);
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    exitApp.mockClear();
    configure();
    sheetOpen = false;
    nav.registerSheet(
      () => sheetOpen,
      () => (sheetOpen = false),
    );
    host = document.createElement('div');
    document.body.append(host);
    await router.navigateByUrl('/overview');
  });

  afterEach(() => {
    host.remove();
    vi.useRealTimers();
  });

  /** A layer that closes on Escape, as every dialog and picker of the app does. */
  function layer(testId: string): { closed: () => boolean } {
    const el = document.createElement('div');
    el.setAttribute('role', 'dialog');
    el.dataset['testid'] = testId;
    let closed = false;
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closed = true;
        el.remove();
      }
    });
    host.append(el);
    return { closed: () => closed };
  }

  it('closes the More sheet before anything below it', () => {
    sheetOpen = true;
    const dialog = layer('dialog');
    press();
    expect(sheetOpen).toBe(false);
    expect(dialog.closed()).toBe(false);
    press();
    expect(dialog.closed()).toBe(true);
    expect(exitApp).not.toHaveBeenCalled();
  });

  it('closes the topmost dialog or picker first, one per press', () => {
    const dialog = layer('dialog');
    const picker = layer('picker');
    press();
    expect(picker.closed()).toBe(true);
    expect(dialog.closed()).toBe(false);
    press();
    expect(dialog.closed()).toBe(true);
    expect(nav.exitHint()).toBe(false);
  });

  it('closes the onboarding guide', () => {
    const guide = document.createElement('section');
    guide.dataset['testid'] = 'onboarding-guide';
    const dismissed = vi.fn();
    guide.addEventListener('keydown', dismissed);
    host.append(guide);
    press();
    expect(dismissed).toHaveBeenCalledTimes(1);
  });

  it('does not touch the lock screen', () => {
    const lock = layer('lock-screen');
    press();
    expect(lock.closed()).toBe(false);
    expect(nav.exitHint()).toBe(true);
  });

  it('goes back from a sub-view', async () => {
    await router.navigateByUrl('/rules');
    const back = vi.spyOn(TestBed.inject(Location), 'back');
    press();
    expect(back).toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
  });

  it('goes home from a sub-view that was the first view', async () => {
    TestBed.resetTestingModule();
    configure();
    await router.navigateByUrl('/rules');
    press();
    await vi.advanceTimersByTimeAsync(0);
    expect(router.url).toBe('/overview');
    expect(nav.exitHint()).toBe(false);
  });

  it('on home, hints first and exits on a second press within 2 s', () => {
    press();
    expect(nav.exitHint()).toBe(true);
    expect(exitApp).not.toHaveBeenCalled();
    vi.advanceTimersByTime(EXIT_WINDOW_MS - 1);
    press();
    expect(exitApp).toHaveBeenCalledTimes(1);
    expect(nav.exitHint()).toBe(false);
  });

  it('on home, a press after the 2 s window only hints again', () => {
    press();
    vi.advanceTimersByTime(EXIT_WINDOW_MS);
    expect(nav.exitHint()).toBe(false);
    press();
    expect(exitApp).not.toHaveBeenCalled();
    expect(nav.exitHint()).toBe(true);
  });
});

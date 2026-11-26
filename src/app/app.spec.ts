import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';
import { Transaction } from './data/model';
import { Store } from './data/store';
import { HeaderEvents } from './header-events';

const tx: Transaction = {
  id: 't',
  amountCents: 100,
  categoryId: 'x',
  date: '2026-11-26',
  note: '',
  source: 'manual',
};

describe('App', () => {
  afterEach(() => {
    delete document.documentElement.dataset['theme'];
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: appConfig.providers,
    }).compileComponents();
  });

  it('renders the logo, eight nav links and the mascot slot', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.logo-name')?.textContent).toContain('Kakeibo');
    expect(el.querySelectorAll('.nav-link').length).toBe(8);
    expect(el.querySelector('[data-testid="mascot-slot"]')).toBeTruthy();
  });

  it('highlights the entry of the active route', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/budgets');
    await fixture.whenStable();
    const active = (fixture.nativeElement as HTMLElement).querySelectorAll('.nav-link.active');
    expect(active.length).toBe(1);
    expect(active[0].textContent).toContain('Budgets');
  });

  it('shows the title of the active route in the header', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const title = () => (fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent;

    await router.navigateByUrl('/annual');
    await fixture.whenStable();
    expect(title()).toBe('2026 at a glance');

    await router.navigateByUrl('/boss-battle');
    await fixture.whenStable();
    expect(title()).toBe('Boss battle');
  });

  it('keeps the title when the URL has query params or a fragment', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/budgets?month=2026-11#top');
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent).toBe('Budgets');
  });

  it('shows the overview title when the app starts on an unknown URL', async () => {
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/nope');
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent).toBe(
      'Overview',
    );
  });

  it('cycles the theme with the sidebar button and saves the choice', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector<HTMLButtonElement>('[data-testid="theme-toggle"]')!;
    expect(button.textContent).toContain('System');

    button.click();
    await fixture.whenStable();
    expect(button.textContent).toContain('Light');
    expect(document.documentElement.dataset['theme']).toBe('light');

    button.click();
    await fixture.whenStable();
    expect(button.textContent).toContain('Dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(JSON.parse(localStorage.getItem('kakeibo')!).settings.theme).toBe('dark');
  });

  describe('month switcher', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-26T12:00:00'));
    });
    afterEach(() => vi.useRealTimers());

    const q = (fixture: { nativeElement: unknown }, id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);

    it('steps the selected month back and forward across a year boundary', async () => {
      const fixture = TestBed.createComponent(App);
      await TestBed.inject(Router).navigateByUrl('/overview');
      await fixture.whenStable();
      expect(q(fixture, 'month-label')!.textContent).toBe('November 2026');

      q(fixture, 'month-next')!.click();
      q(fixture, 'month-next')!.click();
      await fixture.whenStable();
      expect(q(fixture, 'month-label')!.textContent).toBe('January 2027');

      q(fixture, 'month-prev')!.click();
      await fixture.whenStable();
      expect(q(fixture, 'month-label')!.textContent).toBe('December 2026');
    });

    it('shows the switcher on month views and hides it on Annual and Wardrobe', async () => {
      const fixture = TestBed.createComponent(App);
      const router = TestBed.inject(Router);
      for (const [url, visible] of [
        ['/budgets', true],
        ['/annual', false],
        ['/categories', true],
        ['/wardrobe', false],
      ] as const) {
        await router.navigateByUrl(url);
        await fixture.whenStable();
        expect(!!q(fixture, 'month-switcher'), url).toBe(visible);
      }
    });
  });

  describe('header chips and add button', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-26T12:00:00'));
    });
    afterEach(() => vi.useRealTimers());

    async function render() {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      return fixture;
    }
    const q = (fixture: { nativeElement: unknown }, id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`)!;

    it('shows streak and level from the game state, also on views without the switcher', async () => {
      const fixture = await render();
      const store = TestBed.inject(Store);
      const days = Array.from(
        { length: 12 },
        (_, i) => `2026-11-${String(i + 15).padStart(2, '0')}`,
      );
      store.update((d) => ({
        ...d,
        transactions: days.map((date) => ({ ...tx, id: date, date })),
        game: { ...d.game, xp: 1240 },
      }));
      await TestBed.inject(Router).navigateByUrl('/annual');
      await fixture.whenStable();
      expect(q(fixture, 'streak-chip').textContent).toContain('12 days');
      expect(q(fixture, 'level-chip').textContent).toContain('Lv 9 · 1240 XP');
    });

    it('uses the singular for a one-day streak', async () => {
      const fixture = await render();
      TestBed.inject(Store).update((d) => ({
        ...d,
        transactions: [{ ...tx, date: '2026-11-26' }],
      }));
      await fixture.whenStable();
      expect(q(fixture, 'streak-chip').textContent).toContain('1 day');
      expect(q(fixture, 'streak-chip').textContent).not.toContain('1 days');
    });

    it('opens the add-expense dialog from the header button', async () => {
      const fixture = await render();
      expect(fixture.nativeElement.querySelector('[data-testid="expense-dialog"]')).toBeNull();
      q(fixture, 'add-expense').click();
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelector('[data-testid="expense-dialog"]')).toBeTruthy();
    });

    it('raises an add-expense request on every click', async () => {
      const fixture = await render();
      const events = TestBed.inject(HeaderEvents);
      expect(events.addExpenseRequested()).toBe(0);
      q(fixture, 'add-expense').click();
      q(fixture, 'add-expense').click();
      expect(events.addExpenseRequested()).toBe(2);
    });
  });
});

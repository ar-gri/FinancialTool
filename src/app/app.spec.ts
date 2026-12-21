import { NAV_GROUPS } from './nav';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App, VIEW_ENTER_MS } from './app';
import { appConfig } from './app.config';
import { Transaction } from './data/model';
import { parseMonthKey } from './data/month';
import { STORAGE } from './data/storage';
import { emptyData, Store } from './data/store';
import { HeaderEvents } from './header-events';
import { I18n } from './i18n/i18n';
import { Onboarding } from './onboarding/onboarding';
import { AppLock } from './lock/app-lock';
import { QUICK_ADD } from './platform/quick-add';
import { APP_UPDATE } from './update/updater';
import { CHEER_DURATION_MS, GameEvents } from './mascot/game-events';
import { COMDIRECT } from './comdirect/comdirect-bridge';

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

  it('renders the logo, fifteen nav links and the mascot slot', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.logo-name')?.textContent).toContain('Kakeibo');
    expect(el.querySelectorAll('.nav-link').length).toBe(14);
    expect(el.querySelector('[data-testid="mascot-slot"]')).toBeTruthy();
  });

  it('renders the phone tab bar with home, budgets, transactions, more and the add button', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const labels = [...el.querySelectorAll('.tab-bar .tab')].map((tab) => tab.textContent?.trim());
    expect(labels).toEqual(['Home', 'Budgets', 'Transactions', 'More']);
    expect(el.querySelector('[data-testid="tab-add-expense"]')).toBeTruthy();
  });

  it('opens the More sheet, closes it on navigation and marks More active for other views', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const el = fixture.nativeElement as HTMLElement;
    const sheet = () => el.querySelector('[data-testid="more-sheet"]') as HTMLElement;
    const more = () => el.querySelector('[data-testid="tab-more"]') as HTMLButtonElement;
    await router.navigateByUrl('/overview');
    await fixture.whenStable();
    expect(sheet().classList).not.toContain('open');

    more().click();
    await fixture.whenStable();
    expect(sheet().classList).toContain('open');
    expect(more().getAttribute('aria-expanded')).toBe('true');

    await router.navigateByUrl('/quests');
    await fixture.whenStable();
    expect(sheet().classList).not.toContain('open');
    expect(more().classList).toContain('active');
  });

  it('splits the More sheet into navigation and settings with Reset only inside settings', async () => {
    const fixture = TestBed.createComponent(App);
    const el = fixture.nativeElement as HTMLElement;
    const q = (id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement;
    const sheet = () => q('more-sheet');
    await fixture.whenStable();

    const group = q('settings-group');
    expect(group.contains(q('theme-toggle'))).toBe(true);
    expect(group.contains(q('language-select'))).toBe(true);
    expect(el.querySelector('nav.nav')!.contains(q('reset-open'))).toBe(false);
    expect(q('danger-zone').contains(q('reset-open'))).toBe(true);
    expect(group.contains(q('danger-zone'))).toBe(true);

    q('tab-more').click();
    await fixture.whenStable();
    expect(sheet().classList).not.toContain('settings-open');
    q('settings-open').click();
    await fixture.whenStable();
    expect(sheet().classList).toContain('settings-open');
    q('settings-back').click();
    await fixture.whenStable();
    expect(sheet().classList).not.toContain('settings-open');

    q('settings-open').click();
    q('tab-more').click(); // close
    q('tab-more').click(); // reopen
    await fixture.whenStable();
    expect(sheet().classList).not.toContain('settings-open');
  });

  it('flags the entries that already have a phone tab so the More sheet can hide them', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const flagged = [...el.querySelectorAll('.nav-link.has-tab')].map((link) =>
      link.getAttribute('href'),
    );
    expect(flagged).toEqual(['#/overview', '#/budgets', '#/transactions']);
  });

  it('groups the More sheet under Money, Bank and Play, without tab entries or Sync in a browser', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const groups = [...el.querySelectorAll('[data-testid="nav-group"]')].map((group) => ({
      heading: group.querySelector('.nav-heading')?.textContent?.trim(),
      links: [...group.querySelectorAll('.nav-link')].map((link) => link.getAttribute('href')),
    }));
    expect(groups).toEqual([
      {
        heading: 'Money',
        links: ['#/recurring', '#/annual', '#/transfer', '#/goals'],
      },
      { heading: 'Bank', links: ['#/import', '#/comdirect', '#/rules'] },
      { heading: 'Play', links: ['#/quests', '#/boss-battle', '#/wardrobe', '#/shop'] },
    ]);
  });

  it('translates the More sheet headings into German', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    TestBed.inject(I18n).setLanguage('de');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const headings = [...el.querySelectorAll('[data-testid="nav-group"] .nav-heading')];
    expect(headings.map((h) => h.textContent?.trim())).toEqual(['Geld', 'Bank', 'Spiel']);
    const sections = [...el.querySelectorAll('[data-testid="settings-group"] .nav-heading')];
    expect(sections.map((h) => h.textContent?.trim())).toEqual([
      'Darstellung & Sprache',
      'Rückmeldung',
      'Sicherheit',
      'Hilfe & Rückblick',
      'Gefahrenbereich',
    ]);
    localStorage.removeItem('kakeibo');
  });

  it('adds an expense from the centre tab button', async () => {
    const fixture = TestBed.createComponent(App);
    const events = TestBed.inject(HeaderEvents);
    const spy = vi.spyOn(events, 'requestAddExpense');
    await fixture.whenStable();
    (fixture.nativeElement.querySelector('[data-testid="tab-add-expense"]') as HTMLElement).click();
    expect(spy).toHaveBeenCalled();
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

  // The fade-up gives blocks a transform; a dialog opened later must not get it, or it sits
  // trapped under the header and tab bar and opens in two steps.
  it('marks the view as entering only for the fade-up after a navigation', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const slide = () => (fixture.nativeElement as HTMLElement).querySelector('.view-slide')!;
    await router.navigateByUrl('/budgets');
    await fixture.whenStable();
    expect(slide().classList).toContain('entering');

    await new Promise((resolve) => setTimeout(resolve, VIEW_ENTER_MS + 20));
    fixture.detectChanges();
    expect(slide().classList).not.toContain('entering');

    await router.navigateByUrl('/annual');
    await fixture.whenStable();
    expect(slide().classList).toContain('entering');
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

  describe('language', () => {
    afterEach(() => {
      const saved = JSON.parse(localStorage.getItem('kakeibo') ?? '{}');
      if (saved.settings) delete saved.settings.language;
      localStorage.setItem('kakeibo', JSON.stringify(saved));
    });

    const select = (fixture: { nativeElement: unknown }) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
        '[data-testid="language-select"]',
      )!;
    const choose = async (
      fixture: { whenStable: () => Promise<unknown>; nativeElement: unknown },
      value: string,
    ) => {
      const el = select(fixture);
      el.value = value;
      el.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };

    it('offers both languages by their own names, labelled for screen readers', async () => {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      const el = select(fixture);
      expect(Array.from(el.options).map((o) => o.textContent?.trim())).toEqual([
        'English',
        'Deutsch',
      ]);
      expect(el.getAttribute('aria-label')).toBe('Language');
    });

    it('switches nav labels, title, month label and theme label to German and saves it', async () => {
      const fixture = TestBed.createComponent(App);
      const store = TestBed.inject(Store);
      await TestBed.inject(Router).navigateByUrl('/overview');
      const { year, month } = parseMonthKey(store.selectedMonth());
      store.stepMonth((2026 - year) * 12 + (3 - month));
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;

      await choose(fixture, 'de');
      expect(el.querySelector('.nav-link')?.textContent).toContain('Übersicht');
      expect(el.querySelector('h1')?.textContent).toBe('Übersicht');
      expect(el.querySelector('[data-testid="month-label"]')?.textContent).toBe('März 2026');
      expect(el.querySelector('[data-testid="theme-toggle"]')?.textContent).toMatch(
        /Design: (System|Hell|Dunkel)/,
      );
      expect(JSON.parse(localStorage.getItem('kakeibo')!).settings.language).toBe('de');
      expect(select(fixture).value).toBe('de');

      await choose(fixture, 'en');
      expect(el.querySelector('[data-testid="month-label"]')?.textContent).toBe('March 2026');
    });

    it('switches the mascot bubble text with the language', async () => {
      const fixture = TestBed.createComponent(App);
      await TestBed.inject(Router).navigateByUrl('/wardrobe');
      await fixture.whenStable();
      const bubble = () =>
        (fixture.nativeElement as HTMLElement).querySelector('[data-testid="mascot-bubble"]')!
          .textContent;
      expect(bubble()).toContain('You own');

      await choose(fixture, 'de');
      expect(bubble()).toContain('Du besitzt');
    });
  });

  describe('first-run guide', () => {
    beforeEach(() => localStorage.removeItem('kakeibo'));

    const guide = (el: HTMLElement) => el.querySelector('[data-testid="onboarding-guide"]');
    const click = (el: HTMLElement, id: string) =>
      el.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!.click();

    it('shows on first start, stays dismissed after "Got it", and reopens from the sidebar', async () => {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      expect(guide(el)).not.toBeNull();

      click(el, 'guide-dismiss');
      await fixture.whenStable();
      expect(guide(el)).toBeNull();
      expect(JSON.parse(localStorage.getItem('kakeibo')!).settings.onboardingDismissed).toBe(true);

      click(el, 'guide-reopen');
      await fixture.whenStable();
      expect(guide(el)).not.toBeNull();

      el.querySelector('[data-testid="onboarding-guide"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape' }),
      );
      await fixture.whenStable();
      expect(guide(el)).toBeNull();
    });

    it('opens the month reflection from the More menu', async () => {
      const data = emptyData();
      data.settings.onboardingDismissed = true;
      localStorage.setItem('kakeibo', JSON.stringify(data));
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="reflection-dialog"]')).toBeNull();

      click(el, 'reflection-open');
      await fixture.whenStable();
      expect(el.querySelector('[data-testid="reflection-dialog"]')).not.toBeNull();
    });

    it('opens the past reflections from the More menu', async () => {
      const data = emptyData();
      data.settings.onboardingDismissed = true;
      localStorage.setItem('kakeibo', JSON.stringify(data));
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="reflection-history"]')).toBeNull();

      click(el, 'reflection-history-open');
      await fixture.whenStable();
      expect(el.querySelector('[data-testid="reflection-history"]')).not.toBeNull();
    });

    it('stays hidden when it was dismissed in an earlier session', async () => {
      const data = emptyData();
      data.settings.onboardingDismissed = true;
      localStorage.setItem('kakeibo', JSON.stringify(data));
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      expect(guide(fixture.nativeElement)).toBeNull();
    });

    it('opens the add-expense dialog from its first step and closes itself', async () => {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      click(el, 'guide-expense');
      await fixture.whenStable();
      expect(guide(el)).toBeNull();
      expect(el.querySelector('[data-testid="expense-dialog"]')).toBeTruthy();
    });

    it('opens Budgets and Import from the other steps', async () => {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const router = TestBed.inject(Router);
      click(el, 'guide-budget');
      await fixture.whenStable();
      expect(router.url).toBe('/budgets');
      TestBed.inject(Onboarding).open();
      await fixture.whenStable();
      click(el, 'guide-import');
      await fixture.whenStable();
      expect(router.url).toBe('/import');
    });
  });

  describe('mascot', () => {
    afterEach(() => vi.useRealTimers());

    const bubble = (fixture: { nativeElement: unknown }) =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="mascot-bubble"]')!
        .textContent;

    it('shows the message of the active view', async () => {
      const fixture = TestBed.createComponent(App);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/import');
      await fixture.whenStable();
      const import_ = bubble(fixture);
      await router.navigateByUrl('/wardrobe');
      await fixture.whenStable();
      expect(bubble(fixture)).toContain('You own');
      expect(bubble(fixture)).not.toBe(import_);
    });

    it('computes the overview message from the store', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-26T12:00:00'));
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      const store = TestBed.inject(Store);
      store.update((d) => ({
        ...d,
        categories: [{ id: 'c', name: 'Food', icon: 'x', color: '#fff', monthlyLimitCents: 100 }],
        transactions: [],
      }));
      await TestBed.inject(Router).navigateByUrl('/overview');
      await fixture.whenStable();
      expect(bubble(fixture)).toMatch(/^1\s€ left/);
    });

    it('draws the equipped items', async () => {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      const store = TestBed.inject(Store);
      store.update((d) => ({
        ...d,
        game: { ...d.game, equipped: { head: 'crown', face: null, neck: 'scarf' } },
      }));
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('.crown-fill')).not.toBeNull();
      expect(el.querySelector('.scarf-band')).not.toBeNull();
      expect(el.querySelector('.lens')).toBeNull();
    });

    it('cheers with raised arms after a game event, then returns to the view message', async () => {
      TestBed.overrideProvider(CHEER_DURATION_MS, { useValue: 30 });
      const fixture = TestBed.createComponent(App);
      await TestBed.inject(Router).navigateByUrl('/import');
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const before = bubble(fixture);

      TestBed.inject(GameEvents).emit('expense-added');
      await fixture.whenStable();
      expect(bubble(fixture)).not.toBe(before);
      expect(el.querySelector('app-mochi')!.getAttribute('data-arms')).toBe('up');

      await new Promise((resolve) => setTimeout(resolve, 60));
      await fixture.whenStable();
      expect(bubble(fixture)).toBe(before);
      expect(el.querySelector('app-mochi')!.getAttribute('data-arms')).toBe('down');
    });

    it('restarts the cheer timer on a second event', async () => {
      TestBed.overrideProvider(CHEER_DURATION_MS, { useValue: 80 });
      const fixture = TestBed.createComponent(App);
      await TestBed.inject(Router).navigateByUrl('/import');
      await fixture.whenStable();
      const before = bubble(fixture);
      const events = TestBed.inject(GameEvents);

      events.emit('expense-added');
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 50));
      events.emit('expense-added');
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 50));
      await fixture.whenStable();
      expect(bubble(fixture)).not.toBe(before);
    });

    describe('in the mobile header', () => {
      const header = (fixture: { nativeElement: unknown }) =>
        (fixture.nativeElement as HTMLElement).querySelector('[data-testid="header-mascot"]')!;

      it('links the header mascot to the wardrobe from every main page', async () => {
        for (const url of ['/', '/budget', '/transactions']) {
          const fixture = TestBed.createComponent(App);
          await TestBed.inject(Router).navigateByUrl(url);
          await fixture.whenStable();
          const link = header(fixture).querySelector('a[data-testid="header-mascot-link"]')!;
          expect(link.getAttribute('href')).toBe('#/wardrobe');
          expect(link.getAttribute('aria-label')).toBeTruthy();
          expect(link.querySelector('app-mochi')).not.toBeNull();
        }
      });

      it('sits in the page header with the same bubble, mood and items as the sidebar', async () => {
        const fixture = TestBed.createComponent(App);
        await TestBed.inject(Router).navigateByUrl('/wardrobe');
        await fixture.whenStable();
        TestBed.inject(Store).update((d) => ({
          ...d,
          game: { ...d.game, equipped: { head: 'crown', face: null, neck: null } },
        }));
        await fixture.whenStable();
        const el = fixture.nativeElement as HTMLElement;
        const mobile = header(fixture);
        expect(el.querySelector('main .main-header')!.contains(mobile)).toBe(true);
        expect(
          mobile.querySelector('[data-testid="header-mascot-bubble"]')!.textContent!.trim(),
        ).toBe(bubble(fixture)!.trim());
        const sidebar = el.querySelector('[data-testid="mascot-slot"] app-mochi')!;
        expect(mobile.querySelector('app-mochi')!.innerHTML).toBe(sidebar.innerHTML);
        expect(mobile.querySelector('.crown-fill')).not.toBeNull();
      });

      it('raises its arms and shows the cheer while a game event runs', async () => {
        TestBed.overrideProvider(CHEER_DURATION_MS, { useValue: 30 });
        const fixture = TestBed.createComponent(App);
        await TestBed.inject(Router).navigateByUrl('/import');
        await fixture.whenStable();
        const before = header(fixture).querySelector(
          '[data-testid="header-mascot-bubble"]',
        )!.textContent;

        TestBed.inject(GameEvents).emit('expense-added');
        await fixture.whenStable();
        expect(header(fixture).querySelector('app-mochi')!.getAttribute('data-arms')).toBe('up');
        expect(
          header(fixture).querySelector('[data-testid="header-mascot-bubble"]')!.textContent,
        ).not.toBe(before);

        await new Promise((resolve) => setTimeout(resolve, 60));
        await fixture.whenStable();
        expect(header(fixture).querySelector('app-mochi')!.getAttribute('data-arms')).toBe('down');
      });
    });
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

    it('offers a way back to the current month only while another month is shown', async () => {
      const fixture = TestBed.createComponent(App);
      await TestBed.inject(Router).navigateByUrl('/overview');
      await fixture.whenStable();
      expect(q(fixture, 'month-today')).toBeNull();
      expect(q(fixture, 'streak-chip')).not.toBeNull();

      for (let i = 0; i < 10; i++) q(fixture, 'month-prev')!.click();
      await fixture.whenStable();
      expect(q(fixture, 'month-label')!.textContent).toBe('January 2026');
      // The button takes the place of streak and gold, so the row stays one line.
      expect(q(fixture, 'streak-chip')).toBeNull();
      expect(q(fixture, 'gold-chip')).toBeNull();

      q(fixture, 'month-today')!.click();
      await fixture.whenStable();
      expect(q(fixture, 'month-label')!.textContent).toBe('November 2026');
      expect(q(fixture, 'month-today')).toBeNull();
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

    it('shows streak and the gold balance, also on views without the switcher', async () => {
      const fixture = await render();
      const store = TestBed.inject(Store);
      const days = Array.from(
        { length: 12 },
        (_, i) => `2026-11-${String(i + 14).padStart(2, '0')}`,
      );
      store.update((d) => ({
        ...d,
        transactions: days.map((date) => ({ ...tx, id: date, date })),
        game: { ...d.game, goldEarned: 1240, boughtItems: ['hachimaki'] },
      }));
      await TestBed.inject(Router).navigateByUrl('/annual');
      await fixture.whenStable();
      expect(q(fixture, 'streak-chip').textContent).toContain('12 days');
      // Streak quests and milestones may add gold on top, so compare with the state.
      const { goldEarned } = store.data().game;
      expect(goldEarned).toBeGreaterThanOrEqual(1240);
      expect(q(fixture, 'gold-chip').textContent).toContain(`${goldEarned - 150} gold`);
    });

    it('links the gold chip to the wardrobe and shows a +N badge on a gold gain', async () => {
      const fixture = await render();
      const chip = q(fixture, 'gold-chip');
      expect(chip.getAttribute('href')).toMatch(/\/wardrobe$/);
      expect(fixture.nativeElement.querySelector('[data-testid="gold-gain"]')).toBeNull();
      TestBed.inject(Store).update((d) => ({
        ...d,
        game: { ...d.game, goldEarned: d.game.goldEarned + 10 },
      }));
      await fixture.whenStable();
      expect(q(fixture, 'gold-gain').textContent).toContain('+10');
    });

    it('uses the singular for a one-day streak', async () => {
      const fixture = await render();
      TestBed.inject(Store).update((d) => ({
        ...d,
        transactions: [{ ...tx, date: '2026-11-25' }],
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

  describe('launcher shortcut', () => {
    let fire: (target?: 'add-expense' | 'budgets') => void;
    beforeEach(() => {
      TestBed.overrideProvider(QUICK_ADD, {
        useValue: {
          onRequested: (handler: (target: 'add-expense' | 'budgets') => void) =>
            (fire = (target = 'add-expense') => handler(target)),
        },
      });
    });

    it('opens the add-expense dialog', async () => {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      fire();
      await fixture.whenStable();
      expect(TestBed.inject(HeaderEvents).addExpenseRequested()).toBe(1);
    });

    it('opens Budgets', async () => {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      fire('budgets');
      await fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/budgets');
      expect(TestBed.inject(HeaderEvents).addExpenseRequested()).toBe(0);
    });

    it('waits for the unlock while the app lock is shown', async () => {
      const lock = TestBed.inject(AppLock);
      lock.state.set('locked');
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      fire();
      await fixture.whenStable();
      expect(TestBed.inject(HeaderEvents).addExpenseRequested()).toBe(0);
      lock.state.set('unlocked');
      await fixture.whenStable();
      expect(TestBed.inject(HeaderEvents).addExpenseRequested()).toBe(1);
    });
  });

  describe('dragging the More sheet down', () => {
    function touch(el: Element, type: string, y: number): void {
      const point = [{ clientX: 100, clientY: y }];
      const event = new Event(type, { bubbles: true });
      Object.assign(event, { touches: type === 'touchend' ? [] : point, changedTouches: point });
      el.dispatchEvent(event);
    }

    async function openSheet(): Promise<{
      fixture: ComponentFixture<App>;
      el: HTMLElement;
      sheet: HTMLElement;
    }> {
      const fixture = TestBed.createComponent(App);
      await TestBed.inject(Router).navigateByUrl('/overview');
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      (el.querySelector('[data-testid="tab-more"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      const sheet = el.querySelector<HTMLElement>('[data-testid="more-sheet"]')!;
      return { fixture, el, sheet };
    }

    it('closes the sheet when released past the threshold', async () => {
      const { fixture, el, sheet } = await openSheet();
      touch(sheet, 'touchstart', 100);
      touch(sheet, 'touchmove', 220);
      touch(sheet, 'touchend', 220);
      fixture.detectChanges();
      expect(sheet.classList.contains('open')).toBe(false);
      expect(el.querySelector('[data-testid="more-backdrop"]')!.classList.contains('open')).toBe(
        false,
      );
    });

    it('opens a page with one tap, even when the finger jitters down while tapping', async () => {
      const { fixture, el, sheet } = await openSheet();
      const link = el.querySelector<HTMLAnchorElement>('.nav-link[href$="quests"]')!;
      // 3 px in 2 ms is fast, but it is a tap, not a flick.
      const at = (type: string, y: number, timeStamp: number) => {
        const point = [{ clientX: 100, clientY: y }];
        const event = new Event(type, { bubbles: true });
        Object.assign(event, {
          touches: type === 'touchend' ? [] : point,
          changedTouches: point,
        });
        Object.defineProperty(event, 'timeStamp', { value: timeStamp });
        link.dispatchEvent(event);
      };
      at('touchstart', 100, 1000);
      at('touchmove', 103, 1002);
      at('touchend', 103, 1010);
      fixture.detectChanges();
      expect(sheet.classList.contains('open')).toBe(true);

      link.click();
      await fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/quests');
      expect(sheet.classList.contains('open')).toBe(false);
    });

    it('snaps back when released early', async () => {
      const { fixture, sheet } = await openSheet();
      touch(sheet, 'touchstart', 100);
      touch(sheet, 'touchmove', 130);
      touch(sheet, 'touchend', 130);
      fixture.detectChanges();
      expect(sheet.classList.contains('open')).toBe(true);
    });

    it('leaves a scrolled sheet to scrolling', async () => {
      const { fixture, sheet } = await openSheet();
      sheet.scrollTop = 40;
      Object.defineProperty(sheet, 'scrollTop', { value: 40, configurable: true });
      touch(sheet, 'touchstart', 100);
      touch(sheet, 'touchmove', 260);
      touch(sheet, 'touchend', 260);
      fixture.detectChanges();
      expect(sheet.classList.contains('open')).toBe(true);
    });
  });

  describe('swiping up on the tab bar', () => {
    /** `time` in ms lets a test choose slow drags or quick flicks. */
    function touch(el: Element, type: string, y: number, time = 0): void {
      const point = [{ clientX: 100, clientY: y }];
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { touches: type === 'touchend' ? [] : point, changedTouches: point });
      Object.defineProperty(event, 'timeStamp', { value: time });
      el.dispatchEvent(event);
    }

    async function setup() {
      const fixture = TestBed.createComponent(App);
      await TestBed.inject(Router).navigateByUrl('/overview');
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const bar = el.querySelector<HTMLElement>('[data-testid="tab-bar"]')!;
      const sheet = el.querySelector<HTMLElement>('[data-testid="more-sheet"]')!;
      return { fixture, bar, sheet };
    }

    it('follows the finger while dragging, then opens in one swipe', async () => {
      const { fixture, bar, sheet } = await setup();
      touch(bar, 'touchstart', 600, 0);
      touch(bar, 'touchmove', 560, 200);
      fixture.detectChanges();
      expect(sheet.classList.contains('dragging')).toBe(true);
      expect(sheet.style.getPropertyValue('--sheet-lift')).toBe('-40px');
      touch(bar, 'touchmove', 500, 400);
      touch(bar, 'touchend', 500, 800);
      fixture.detectChanges();
      expect(sheet.classList.contains('open')).toBe(true);
      expect(sheet.classList.contains('dragging')).toBe(false);
    });

    it('opens on a short, fast flick', async () => {
      const { fixture, bar, sheet } = await setup();
      touch(bar, 'touchstart', 600, 0);
      touch(bar, 'touchmove', 570, 30);
      touch(bar, 'touchend', 570, 40);
      fixture.detectChanges();
      expect(sheet.classList.contains('open')).toBe(true);
    });

    it('snaps back when dragged a short way slowly', async () => {
      const { fixture, bar, sheet } = await setup();
      touch(bar, 'touchstart', 600, 0);
      touch(bar, 'touchmove', 560, 400);
      touch(bar, 'touchend', 560, 900);
      fixture.detectChanges();
      expect(sheet.classList.contains('open')).toBe(false);
      expect(sheet.classList.contains('dragging')).toBe(false);
    });

    it('shows every group in the sheet opened from the home page', async () => {
      const { fixture, bar, sheet } = await setup();
      touch(bar, 'touchstart', 600);
      touch(bar, 'touchend', 520);
      fixture.detectChanges();
      expect(sheet.querySelectorAll('[data-testid="nav-group"]').length).toBe(3);
    });

    it('does not open from a swipe that starts on the add expense button', async () => {
      const { fixture, bar, sheet } = await setup();
      const add = bar.querySelector<HTMLElement>('[data-testid="tab-add-expense"]')!;
      touch(add, 'touchstart', 600, 0);
      touch(add, 'touchmove', 560, 200);
      touch(add, 'touchend', 500, 800);
      fixture.detectChanges();
      expect(sheet.classList.contains('open')).toBe(false);
      expect(sheet.classList.contains('dragging')).toBe(false);
    });

    it('leaves a tap alone', async () => {
      const { fixture, bar, sheet } = await setup();
      touch(bar, 'touchstart', 600);
      touch(bar, 'touchmove', 598, 20);
      touch(bar, 'touchend', 598, 40);
      fixture.detectChanges();
      expect(sheet.classList.contains('open')).toBe(false);
      expect(sheet.classList.contains('dragging')).toBe(false);
    });
  });

  describe('swiping between phone tabs', () => {
    function touch(main: Element, type: string, x: number, y = 0): void {
      const point = [{ clientX: x, clientY: y }];
      const event = new Event(type, { bubbles: true });
      Object.assign(event, {
        touches: type === 'touchend' ? [] : point,
        changedTouches: point,
      });
      main.dispatchEvent(event);
    }

    async function swipe(path: string, from: number, to: number): Promise<string> {
      const fixture = TestBed.createComponent(App);
      const router = TestBed.inject(Router);
      await router.navigateByUrl(path);
      await fixture.whenStable();
      const main = (fixture.nativeElement as HTMLElement).querySelector('main')!;
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      touch(main, 'touchstart', from);
      touch(main, 'touchend', to);
      await fixture.whenStable();
      return router.url;
    }

    afterEach(() => vi.unstubAllGlobals());

    it('ignores swipes while the More sheet is open', async () => {
      const fixture = TestBed.createComponent(App);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/overview');
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      (el.querySelector('[data-testid="tab-more"]') as HTMLButtonElement).click();
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      touch(el.querySelector('main')!, 'touchstart', 300);
      touch(el.querySelector('main')!, 'touchend', 100);
      await fixture.whenStable();
      expect(router.url).toBe('/overview');
    });

    it('shows the next tab when swiping left and the previous when swiping right', async () => {
      expect(await swipe('/overview', 300, 100)).toBe('/budgets');
      expect(await swipe('/budgets', 100, 300)).toBe('/overview');
    });

    it('moves the view with the finger and releases it when the swipe ends', async () => {
      const fixture = TestBed.createComponent(App);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/budgets');
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const main = el.querySelector('main')!;
      const slide = el.querySelector<HTMLElement>('.view-slide')!;
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      touch(main, 'touchstart', 300);
      touch(main, 'touchmove', 220);
      fixture.detectChanges();
      expect(slide.style.transform).toBe('translateX(-80px)');
      touch(main, 'touchend', 100);
      await fixture.whenStable();
      expect(slide.style.transform).toBe('');
      expect(slide.classList).toContain('slide-from-right');
    });

    it('does not move or switch the view when a downward drag turns left', async () => {
      const fixture = TestBed.createComponent(App);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/budgets');
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const main = el.querySelector('main')!;
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      touch(main, 'touchstart', 300, 100);
      touch(main, 'touchmove', 300, 160);
      touch(main, 'touchmove', 150, 170);
      fixture.detectChanges();
      expect(el.querySelector<HTMLElement>('.view-slide')!.style.transform).toBe('');
      touch(main, 'touchend', 100, 170);
      await fixture.whenStable();
      expect(router.url).toBe('/budgets');
    });

    it('dampens the drag where no neighbouring tab exists', async () => {
      const fixture = TestBed.createComponent(App);
      await TestBed.inject(Router).navigateByUrl('/overview');
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      touch(el.querySelector('main')!, 'touchstart', 100);
      touch(el.querySelector('main')!, 'touchmove', 180);
      fixture.detectChanges();
      expect(el.querySelector<HTMLElement>('.view-slide')!.style.transform).toBe(
        'translateX(20px)',
      );
    });

    it('stays put at the first tab and swipes left nowhere from Transactions', async () => {
      expect(await swipe('/overview', 100, 300)).toBe('/overview');
      expect(await swipe('/transactions', 300, 100)).toBe('/transactions');
    });

    it('follows the bottom tab bar order: overview, budgets, transactions', async () => {
      expect(await swipe('/overview', 300, 100)).toBe('/budgets');
      expect(await swipe('/budgets', 300, 100)).toBe('/transactions');
      expect(await swipe('/transactions', 100, 300)).toBe('/budgets');
      expect(await swipe('/budgets', 100, 300)).toBe('/overview');
    });

    it('swipes right from every view behind More to Transactions, not left', async () => {
      for (const path of NAV_GROUPS.flatMap((group) => group.paths)) {
        expect(await swipe(`/${path}`, 100, 300)).toBe('/transactions');
      }
      expect(await swipe('/rules', 300, 100)).toBe('/rules');
    });

    it('slides the new view in from the left after that swipe', async () => {
      const fixture = TestBed.createComponent(App);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/rules');
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const main = el.querySelector('main')!;
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      touch(main, 'touchstart', 100);
      touch(main, 'touchend', 300);
      await fixture.whenStable();
      fixture.detectChanges();
      expect(el.querySelector('.view-slide')!.classList).toContain('slide-from-left');
    });
  });
});

describe('App pull-to-refresh', () => {
  const touch = (main: Element, type: string, x: number, y: number): void => {
    const point = [{ clientX: x, clientY: y }];
    const event = new Event(type, { bubbles: true });
    Object.assign(event, { touches: type === 'touchend' ? [] : point, changedTouches: point });
    main.dispatchEvent(event);
  };

  async function setup(path: string, rows = 0) {
    const fetchTransactions = vi.fn(async () => ({
      ok: true as const,
      rows: Array.from({ length: rows }, (_, i) => ({
        reference: `r${i}`,
        bookingDate: '2026-11-30',
        amountCents: -500,
        payee: 'REWE',
        purpose: '',
      })),
      balanceCents: null,
    }));
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        ...appConfig.providers,
        { provide: STORAGE, useValue: { load: async () => null, save: async () => {} } },
        {
          provide: COMDIRECT,
          useValue: { status: async () => ({ ok: false }), fetchTransactions },
        },
      ],
    }).compileComponents();
    const store = TestBed.inject(Store);
    await store.init();
    store.addCategory({ name: 'Other', icon: '他', color: '#888888' });
    store.setComdirectWindowDays(30);
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl(path);
    await fixture.whenStable();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, main: el.querySelector('main')!, router, fetchTransactions };
  }

  afterEach(() => vi.unstubAllGlobals());

  it('syncs when pulled past the threshold on the Overview and reports new bookings', async () => {
    const { fixture, el, main, fetchTransactions } = await setup('/overview', 2);
    touch(main, 'touchstart', 100, 0);
    touch(main, 'touchmove', 100, 60);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="pull-label"]')?.textContent).toContain('Sync?');
    touch(main, 'touchmove', 100, 200);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="pull-label"]')?.textContent).toContain('Let go');
    touch(main, 'touchend', 100, 200);
    await fixture.whenStable();
    expect(fetchTransactions).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[data-testid="pull-label"]')?.textContent).toContain('2 new bookings');
  });

  it('says "Up to date" when nothing new arrived, also on Transactions', async () => {
    const { fixture, el, main } = await setup('/transactions');
    touch(main, 'touchstart', 100, 0);
    touch(main, 'touchmove', 100, 200);
    touch(main, 'touchend', 100, 200);
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="pull-label"]')?.textContent).toContain('Up to date');
  });

  it('keeps the page still when a pull turns back up in the same motion', async () => {
    const { main } = await setup('/overview', 2);
    touch(main, 'touchstart', 100, 100);
    touch(main, 'touchmove', 100, 200);
    const up = new Event('touchmove', { bubbles: true, cancelable: true });
    Object.assign(up, { touches: [{ clientX: 100, clientY: 60 }] });
    main.dispatchEvent(up);
    expect(up.defaultPrevented).toBe(true);
  });

  it('locks the view scroll while pulling, so the browser cannot push it up', async () => {
    const { main, fixture } = await setup('/overview', 2);
    touch(main, 'touchstart', 100, 100);
    touch(main, 'touchmove', 100, 200);
    fixture.detectChanges();
    expect(main.classList.contains('pulling')).toBe(true);
    touch(main, 'touchend', 100, 60);
    fixture.detectChanges();
    expect(main.classList.contains('pulling')).toBe(false);
  });

  it('does not sync on a short pull, on other views, or when the view is scrolled', async () => {
    const short = await setup('/overview');
    touch(short.main, 'touchstart', 100, 0);
    touch(short.main, 'touchmove', 100, 60);
    touch(short.main, 'touchend', 100, 60);
    await short.fixture.whenStable();
    expect(short.fetchTransactions).not.toHaveBeenCalled();
    short.main.scrollTop = 40;
    Object.defineProperty(short.main, 'scrollTop', { value: 40, configurable: true });
    touch(short.main, 'touchstart', 100, 0);
    touch(short.main, 'touchmove', 100, 200);
    touch(short.main, 'touchend', 100, 200);
    await short.fixture.whenStable();
    expect(short.fetchTransactions).not.toHaveBeenCalled();
  });

  it('never syncs when the view scrolls back to the top during the drag', async () => {
    const { fixture, main, fetchTransactions } = await setup('/overview');
    let top = 0;
    Object.defineProperty(main, 'scrollTop', { get: () => top, configurable: true });
    touch(main, 'touchstart', 100, 0);
    top = 30; // momentum scroll still moving the view
    touch(main, 'touchmove', 100, 20);
    top = 0; // ...and it arrives at the top while the finger keeps going down
    touch(main, 'touchmove', 100, 200);
    touch(main, 'touchend', 100, 200);
    await fixture.whenStable();
    expect(fetchTransactions).not.toHaveBeenCalled();
  });

  it('cancels with no sync when the finger moves back up before letting go', async () => {
    const { fixture, main, fetchTransactions } = await setup('/overview');
    touch(main, 'touchstart', 100, 0);
    touch(main, 'touchmove', 100, 200);
    touch(main, 'touchmove', 100, 60);
    touch(main, 'touchend', 100, 60);
    await fixture.whenStable();
    expect(fetchTransactions).not.toHaveBeenCalled();
  });

  it('leaves horizontal drags to the view swipe', async () => {
    const { fixture, el, main, router, fetchTransactions } = await setup('/overview');
    touch(main, 'touchstart', 300, 0);
    touch(main, 'touchmove', 220, 10);
    touch(main, 'touchend', 100, 10);
    await fixture.whenStable();
    expect(fetchTransactions).not.toHaveBeenCalled();
    expect(router.url).toBe('/budgets');
    expect(el.querySelector('[data-testid="pull-label"]')).toBeNull();
  });
});

describe('App navigation with sync', () => {
  it('shows the sync link in the Bank group where the shell can sync', async () => {
    const secrets = {
      get: async () => null,
      set: async () => {},
      remove: async () => {},
      clear: async () => {},
    };
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        ...appConfig.providers,
        {
          provide: STORAGE,
          useValue: {
            load: async () => null,
            save: async () => {},
            sync: {
              secrets,
              fetch: async () => ({ ok: false, status: 500, text: async () => '' }),
            },
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.nav-link').length).toBe(15);
    const bank = el.querySelectorAll('[data-testid="nav-group"]')[1];
    const hrefs = [...bank.querySelectorAll('.nav-link')].map((l) => l.getAttribute('href'));
    expect(hrefs).toEqual(['#/import', '#/comdirect', '#/sync', '#/rules']);
  });
});

describe('App while an update downloads', () => {
  async function render(install: () => Promise<void>) {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        ...appConfig.providers,
        {
          provide: APP_UPDATE,
          useValue: {
            check: async () => ({ version: '1.2.0', apkUrl: 'https://x/a.apk' }),
            install,
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('makes the app behind the dialog inert but not the dialog', async () => {
    const el = await render(() => new Promise(() => {}));
    for (const selector of ['main', 'aside', 'nav.tab-bar']) {
      expect(el.querySelector(selector)?.hasAttribute('inert')).toBe(true);
    }
    expect(el.querySelector('app-update-notice')?.hasAttribute('inert')).toBe(false);
    expect(el.querySelector('[data-testid="update-dialog"]')).toBeTruthy();
  });

  it('gives the app back once the installer is open', async () => {
    const el = await render(async () => {});
    expect(el.querySelector('main')?.hasAttribute('inert')).toBe(false);
    expect(el.querySelector('[data-testid="update-dialog"]')).toBeTruthy();
  });
});

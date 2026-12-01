import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { STORAGE, StorageBridge } from '../data/storage';
import { defaultCategories } from '../data/seed';
import { emptyData, Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { OnboardingGuide } from './onboarding-guide';

async function render(stored = emptyData()) {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: STORAGE, useValue: bridge }],
  });
  await TestBed.inject(Store).init();
  const fixture = TestBed.createComponent(OnboardingGuide);
  await fixture.whenStable();
  return fixture;
}

describe('OnboardingGuide', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  const options = (root: HTMLElement) =>
    Array.from(root.querySelectorAll<HTMLInputElement>('[data-testid=guide-option]'));
  const button = (root: HTMLElement, id: string) =>
    root.querySelector<HTMLButtonElement>(`[data-testid=${id}]`)!;

  it('recommends the default categories, none ticked, and adds only the ticked ones', async () => {
    const fixture = await render();
    const root = fixture.nativeElement as HTMLElement;
    const store = TestBed.inject(Store);
    expect(options(root).length).toBe(8);
    expect(options(root).some((o) => o.checked)).toBe(false);
    expect(button(root, 'guide-add-selected').disabled).toBe(true);

    options(root)[0].click();
    options(root)[2].click();
    await fixture.whenStable();
    button(root, 'guide-add-selected').click();
    await fixture.whenStable();

    expect(store.categories().map((c) => c.name)).toEqual(['Rent', 'Dining']);
    expect(options(root).length).toBe(6);
    expect(root.querySelector('[data-testid=guide-mine]')?.textContent).toContain('Rent');
  });

  it('names the recommended categories in German when the language is German', async () => {
    const fixture = await render();
    TestBed.inject(I18n).setLanguage('de');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    options(root)[0].click();
    await fixture.whenStable();
    button(root, 'guide-add-selected').click();
    expect(TestBed.inject(Store).categories()[0].name).toBe('Miete');
  });

  it('hides the recommendations the user already has', async () => {
    const stored = { ...emptyData(), categories: defaultCategories() };
    const root = (await render(stored)).nativeElement as HTMLElement;
    expect(root.querySelector('[data-testid=guide-categories]')).toBeNull();
  });

  it('can be dismissed with nothing ticked and leaves no categories', async () => {
    const fixture = await render();
    const root = fixture.nativeElement as HTMLElement;
    button(root, 'guide-dismiss').click();
    await fixture.whenStable();
    expect(root.querySelector('[data-testid=onboarding-guide]')).toBeNull();
    expect(TestBed.inject(Store).categories()).toEqual([]);
  });

  it('shows English texts by default', async () => {
    const root = (await render()).nativeElement as HTMLElement;
    expect(root.querySelector('h2')?.textContent).toBe('Welcome to Kakeibo');
    expect(root.querySelector('[data-testid=guide-dismiss]')?.textContent).toContain('Got it');
  });

  it('shows German texts when the language is German', async () => {
    const fixture = await render();
    TestBed.inject(I18n).setLanguage('de');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const text = (id: string) =>
      root.querySelector(`[data-testid=${id}]`)!.textContent!.replace(/\s+/g, ' ').trim();
    expect(root.querySelector('h2')?.textContent).toBe('Willkommen bei Kakeibo');
    expect(root.querySelector('p')?.textContent).toContain('Hallo, ich bin Mochi.');
    expect(text('guide-expense')).toBe('Erste Ausgabe hinzufügen');
    expect(text('guide-budget')).toBe('Budget festlegen');
    expect(text('guide-import')).toBe('Kontoauszug importieren');
    expect(text('guide-dismiss')).toBe('Verstanden');
  });

  describe('custom category', () => {
    async function type(fixture: Awaited<ReturnType<typeof render>>, value: string) {
      const input = fixture.nativeElement.querySelector(
        '[data-testid=guide-custom-name]',
      ) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    }

    it('adds the typed name once and clears the field', async () => {
      const fixture = await render();
      const root = fixture.nativeElement as HTMLElement;
      await type(fixture, '  Pets ');
      (root.querySelector('[data-testid=guide-custom-fixed]') as HTMLInputElement).click();
      button(root, 'guide-add-custom').click();
      await fixture.whenStable();
      expect(
        TestBed.inject(Store)
          .categories()
          .map((c) => c.name),
      ).toEqual(['Pets']);
      expect(TestBed.inject(Store).categories()[0].variable).toBe(false);
      expect(
        (root.querySelector('[data-testid=guide-custom-name]') as HTMLInputElement).value,
      ).toBe('');
    });

    it('adds nothing for a blank name or a name the user already has', async () => {
      const fixture = await render();
      const root = fixture.nativeElement as HTMLElement;
      const store = TestBed.inject(Store);
      await type(fixture, '   ');
      expect(button(root, 'guide-add-custom').disabled).toBe(true);
      await type(fixture, 'Pets');
      button(root, 'guide-add-custom').click();
      await type(fixture, 'pets');
      button(root, 'guide-add-custom').click();
      await fixture.whenStable();
      expect(store.categories().length).toBe(1);
    });
  });
});

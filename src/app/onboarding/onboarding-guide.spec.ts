import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SEED_ENABLED } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { OnboardingGuide } from './onboarding-guide';

async function render() {
  const bridge: StorageBridge = {
    seed: false,
    load: () => Promise.resolve(emptyData()),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: STORAGE, useValue: bridge },
      { provide: SEED_ENABLED, useValue: false },
    ],
  });
  await TestBed.inject(Store).init();
  const fixture = TestBed.createComponent(OnboardingGuide);
  await fixture.whenStable();
  return fixture;
}

describe('OnboardingGuide', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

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
});

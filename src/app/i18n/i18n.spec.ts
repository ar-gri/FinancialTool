import { TestBed } from '@angular/core/testing';
import { Language, StoreData } from '../data/model';
import { SEED_ENABLED } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { de } from './de';
import { en } from './en';
import { I18n, systemLanguage } from './i18n';

async function setup(language?: Language, navigatorLanguage = 'en-US') {
  vi.spyOn(globalThis.navigator, 'language', 'get').mockReturnValue(navigatorLanguage);
  const saved: StoreData[] = [];
  const stored = emptyData();
  if (language) stored.settings = { ...stored.settings, language };
  const bridge: StorageBridge = {
    seed: false,
    load: () => Promise.resolve(stored),
    save: (data) => {
      saved.push(data);
      return Promise.resolve();
    },
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: bridge },
      { provide: SEED_ENABLED, useValue: false },
    ],
  });
  await TestBed.inject(Store).init();
  return { i18n: TestBed.inject(I18n), saved };
}

describe('systemLanguage', () => {
  it('maps de-* to German and everything else to English', () => {
    expect(systemLanguage('de-AT')).toBe('de');
    expect(systemLanguage('de')).toBe('de');
    expect(systemLanguage('en-US')).toBe('en');
    expect(systemLanguage('fr')).toBe('en');
    expect(systemLanguage('')).toBe('en');
  });
});

describe('I18n', () => {
  afterEach(() => vi.restoreAllMocks());

  it('uses the system language when nothing is saved', async () => {
    const { i18n } = await setup(undefined, 'de-AT');
    expect(i18n.language()).toBe('de');
    expect(i18n.locale()).toBe('de-DE');
  });

  it('falls back to English on other system languages', async () => {
    const { i18n } = await setup(undefined, 'fr');
    expect(i18n.language()).toBe('en');
    expect(i18n.locale()).toBe('en-US');
  });

  it('lets the saved language win over the system language', async () => {
    const { i18n } = await setup('de', 'en-US');
    expect(i18n.language()).toBe('de');
    TestBed.resetTestingModule();
    const second = await setup('en', 'de-DE');
    expect(second.i18n.language()).toBe('en');
  });

  it('setLanguage switches and persists in settings', async () => {
    const { i18n, saved } = await setup(undefined, 'en-US');
    i18n.setLanguage('de');
    expect(i18n.language()).toBe('de');
    TestBed.tick();
    expect(saved.at(-1)?.settings.language).toBe('de');
    expect(i18n.t('nav.overview')).toBe(de['nav.overview']);
  });

  it('falls back to English, then to the key', async () => {
    const { i18n } = await setup('de');
    vi.spyOn(de, 'nav.import', 'get').mockReturnValue(undefined as unknown as string);
    expect(i18n.t('nav.import')).toBe(en['nav.import']);
    expect(i18n.t('no.such.key')).toBe('no.such.key');
  });

  it('replaces {name} placeholders and keeps unknown ones', async () => {
    const { i18n } = await setup('en');
    const dict = en as Record<string, string>;
    dict['test.greet'] = 'Hi {name}, {n} items, {missing}';
    try {
      expect(i18n.t('test.greet', { name: 'Mochi', n: 3 })).toBe('Hi Mochi, 3 items, {missing}');
    } finally {
      delete dict['test.greet'];
    }
  });

  it('has every English key in German', () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());
  });

  it('formats the month label per language', async () => {
    const { i18n } = await setup('en');
    expect(i18n.formatMonthYear(2026, 11)).toBe('November 2026');
    i18n.setLanguage('de');
    expect(i18n.formatMonthYear(2026, 3)).toBe('März 2026');
  });

  it('formats short dates per language', async () => {
    const { i18n } = await setup('en');
    expect(i18n.formatShortDate('2026-11-02')).toBe('2 Nov');
    i18n.setLanguage('de');
    expect(i18n.formatShortDate('2026-11-02')).toBe('2. Nov.');
  });
});

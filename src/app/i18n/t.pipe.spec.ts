import { TestBed } from '@angular/core/testing';
import { SEED_ENABLED } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { de } from './de';
import { en } from './en';
import { I18n } from './i18n';
import { TPipe } from './t.pipe';

describe('TPipe', () => {
  it('translates and follows language changes', async () => {
    const bridge: StorageBridge = {
      seed: false,
      load: () => Promise.resolve(null),
      save: () => Promise.resolve(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: STORAGE, useValue: bridge },
        { provide: SEED_ENABLED, useValue: false },
      ],
    });
    await TestBed.inject(Store).init();
    const i18n = TestBed.inject(I18n);
    const pipe = TestBed.runInInjectionContext(() => new TPipe());
    i18n.setLanguage('en');
    expect(pipe.transform('shell.language')).toBe(en['shell.language']);
    i18n.setLanguage('de');
    expect(pipe.transform('shell.language')).toBe(de['shell.language']);
  });
});

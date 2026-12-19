import { TestBed } from '@angular/core/testing';
import { StoreData } from './data/model';
import { STORAGE, StorageBridge } from './data/storage';
import { emptyData, Store } from './data/store';
import { SYSTEM_BARS } from './platform/system-bars';
import { ThemeService } from './theme';

class FakeQuery extends EventTarget {
  constructor(public matches: boolean) {
    super();
  }
  flip(matches: boolean) {
    this.matches = matches;
    this.dispatchEvent(Object.assign(new Event('change'), { matches }));
  }
}

const realMatchMedia = window.matchMedia;

async function setup(stored: StoreData | null, osDark: boolean, bars: string[] = []) {
  const query = new FakeQuery(osDark);
  window.matchMedia = (() => query) as unknown as typeof window.matchMedia;
  const saved: StoreData[] = [];
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: (data) => {
      saved.push(data);
      return Promise.resolve();
    },
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: bridge },
      {
        provide: SYSTEM_BARS,
        useValue: { setTheme: (t: string) => (bars.push(t), Promise.resolve()) },
      },
    ],
  });
  await TestBed.inject(Store).init();
  const theme = TestBed.inject(ThemeService);
  TestBed.tick();
  return { theme, query, saved };
}

const html = () => document.documentElement.dataset['theme'];

describe('ThemeService', () => {
  afterEach(() => {
    window.matchMedia = realMatchMedia;
    delete document.documentElement.dataset['theme'];
    document.querySelector('meta[name="theme-color"]')?.remove();
  });

  it('follows a light OS by default, also for a file without a theme field', async () => {
    const { theme } = await setup(emptyData(), false);
    expect(theme.preference()).toBe('system');
    expect(html()).toBe('light');
  });

  it('follows a dark OS and reacts when the OS switches', async () => {
    const { query } = await setup(null, true);
    expect(html()).toBe('dark');
    query.flip(false);
    TestBed.tick();
    expect(html()).toBe('light');
  });

  it('lets an explicit choice win over the OS', async () => {
    const stored = { ...emptyData(), settings: { monthlyBudgetCents: 0, theme: 'light' as const } };
    const { query } = await setup(stored, true);
    expect(html()).toBe('light');
    query.flip(false);
    query.flip(true);
    TestBed.tick();
    expect(html()).toBe('light');
  });

  it('cycles system, light, dark, system and saves each choice', async () => {
    const { theme, saved } = await setup(emptyData(), false);
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      theme.cycle();
      TestBed.tick();
      seen.push(theme.preference());
    }
    expect(seen).toEqual(['light', 'dark', 'system']);
    expect(saved.map((d) => d.settings.theme)).toEqual(['light', 'dark', 'system']);
    expect(html()).toBe('light');
  });

  it('updates theme-color and the native system bars when the theme changes', async () => {
    const bars: string[] = [];
    const { query } = await setup(null, true, bars);
    const color = () =>
      document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;
    expect(color()).toBe('#2b1b25');
    query.flip(false);
    TestBed.tick();
    expect(color()).toBe('#fff3f6');
    expect(bars).toEqual(['dark', 'light']);
  });

  it('works without matchMedia', async () => {
    window.matchMedia = undefined as unknown as typeof window.matchMedia;
    const bridge: StorageBridge = {
      load: () => Promise.resolve(null),
      save: () => Promise.resolve(),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: STORAGE, useValue: bridge }],
    });
    await TestBed.inject(Store).init();
    TestBed.inject(ThemeService);
    TestBed.tick();
    expect(html()).toBe('light');
  });
});

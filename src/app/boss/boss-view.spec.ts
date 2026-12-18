import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StoreData } from '../data/model';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { NOW } from '../game/game';
import { BossView } from './boss-view';

function budgeted(): StoreData {
  const d = emptyData();
  d.categories = [
    { id: 'c', name: 'Food', icon: 'x', color: '#000', monthlyLimitCents: 60000 },
    { id: 'rent', name: 'Rent', icon: 'x', color: '#000', monthlyLimitCents: 90000 },
  ];
  d.game.boss = {
    month: '2026-11',
    name: 'Waste Oni',
    maxHp: 600,
    hp: 600,
    rewardItem: 'lantern',
  };
  return d;
}

const spend = (d: StoreData, date: string, amountCents: number, categoryId = 'c'): void => {
  d.transactions.push({
    id: `t${d.transactions.length}`,
    amountCents,
    categoryId,
    date,
    note: '',
    source: 'manual',
  });
};

async function render(stored: StoreData, now = '2026-11-05T12:00:00') {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: STORAGE, useValue: bridge },
      { provide: NOW, useValue: () => new Date(now) },
    ],
  });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(BossView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const q = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  return { root, q, store, fixture };
}

describe('BossView hit feedback', () => {
  afterEach(() => vi.useRealTimers());

  const removeSpend = (store: Store) => store.update((d) => ({ ...d, transactions: [] }));
  const addSpend = (store: Store) =>
    store.update((d) => {
      const next = structuredClone(d);
      spend(next, '2026-11-02', 16000);
      return next;
    });

  it('shows no hit on the first render', async () => {
    const data = budgeted();
    spend(data, '2026-11-02', 16000);
    const { q } = await render(data);
    expect(q('damage-number')).toBeNull();
  });

  it('shows the damage when HP drops, then clears it, and ignores a rise', async () => {
    const data = budgeted();
    spend(data, '2026-11-02', 16000);
    const { q, store, fixture, root } = await render(data);
    expect(q('hp-text')!.textContent).toBe('600 / 600 HP');
    vi.useFakeTimers();
    removeSpend(store);
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
    expect(q('hp-text')!.textContent).toBe('440 / 600 HP');
    expect(q('damage-number')!.textContent).toContain('-160');
    expect(q('hit-live')!.textContent).toContain('lost 160 HP');
    expect(root.querySelector('.bar')!.classList).toContain('hit');
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(q('damage-number')).toBeNull();
    expect(root.querySelector('.bar')!.classList).not.toContain('hit');
    addSpend(store);
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
    expect(q('hp-text')!.textContent).toBe('600 / 600 HP');
    expect(q('damage-number')).toBeNull();
  });
});

describe('BossView wounded', () => {
  it('shows neither the tag nor the mark with plenty of HP', async () => {
    const { q, root } = await render(budgeted());
    expect(q('wounded-tag')).toBeNull();
    expect(root.querySelector('.portrait app-boss-art')!.getAttribute('data-wounded')).toBeNull();
  });

  it('shows the wounded tag and mark below 25 % HP', async () => {
    const { q, root } = await render(budgeted(), '2026-11-28T12:00:00');
    expect(q('wounded-tag')!.textContent).toContain('Wounded');
    expect(root.querySelector('.portrait app-boss-art')!.getAttribute('data-wounded')).toBe('true');
  });
});

describe('BossView', () => {
  it('asks for a budget when there is no boss', async () => {
    const { q } = await render(emptyData());
    expect(q('no-boss')).not.toBeNull();
    expect(q('no-boss')!.querySelector('a')!.getAttribute('href')).toBe('/budgets');
    expect(q('boss-card')).toBeNull();
  });

  it('shows HP by the pace, days left and the translated reward', async () => {
    const { q, root } = await render(budgeted());
    expect(q('boss-name')!.textContent).toBe('Waste Oni');
    // 4 finished days at 20 € of pace; fixed Rent does not count.
    expect(q('hp-text')!.textContent).toBe('440 / 600 HP');
    expect(q('days-left')!.textContent).toContain('25 days left');
    expect(q('reward')!.textContent).toContain('Paper lantern');
    expect(q('reward')!.textContent).not.toContain('lantern)');
    expect(root.querySelector('[role=progressbar]')!.getAttribute('aria-valuenow')).toBe('440');
    expect(q('budget-line')!.textContent!.replace(/\u00a0/g, ' ')).toContain('0 € of 600 €');
    expect(q('attack-card')).toBeNull();
    expect(q('damage-log')).toBeNull();
    expect(q('stamp')).toBeNull();
  });

  it('shows the lead in euros when ahead of the plan', async () => {
    const data = budgeted();
    spend(data, '2026-11-02', 2000);
    const { q } = await render(data);
    expect(q('lead')!.textContent!.replace(/\u00a0/g, ' ')).toContain(
      'You are 60 € ahead of the plan',
    );
    expect(q('outlook')!.textContent).toContain('Keep the variable budgets');
  });

  it('says how to catch up when behind but still able to win', async () => {
    const data = budgeted();
    spend(data, '2026-11-02', 16000);
    const { q } = await render(data);
    expect(q('lead')!.textContent!.replace(/\u00a0/g, ' ')).toContain(
      'You are 80 € behind the plan',
    );
    expect(q('outlook')!.textContent!.replace(/\u00a0/g, ' ')).toContain(
      'Spend 80 € less than planned to catch up, the boss can still be beaten',
    );
    expect(q('hp-text')!.textContent).toBe('600 / 600 HP');
  });

  it('says plainly that the boss escapes once the limits are exceeded', async () => {
    const data = budgeted();
    spend(data, '2026-11-02', 70000);
    const { q } = await render(data);
    expect(q('outlook')!.textContent).toContain('This boss will escape');
    expect(q('outlook')!.textContent).not.toContain('can still be beaten');
  });

  it('shows a finished month as being evaluated during the grace period', async () => {
    const data = budgeted();
    data.game.boss!.month = '2026-10';
    const { q } = await render(data, '2026-11-02T12:00:00');
    expect(q('evaluating-tag')!.textContent).toContain('Being evaluated');
    expect(q('evaluating')!.textContent).toContain('2026-11-04');
    expect(q('days-left')).toBeNull();
  });

  it('does not show a defeated boss before the month is over', async () => {
    const { q, root } = await render(budgeted(), '2026-11-30T12:00:00');
    expect(root.querySelector('.boss')!.classList).not.toContain('defeated');
    expect(q('stamp')).toBeNull();
    expect(q('hp-text')!.textContent).toBe('1 / 600 HP');
  });

  it('draws the boss of the month with its season and shows description and taunt', async () => {
    const data = budgeted();
    data.game.boss = { ...data.game.boss!, name: 'kitsune' };
    const { q, root } = await render(data);
    const art = root.querySelector('[data-testid="boss-card"] app-boss-art')!;
    expect(art.getAttribute('data-boss')).toBe('kitsune');
    expect(art.getAttribute('data-season')).toBe('autumn');
    expect(q('boss-name')!.textContent).toBe('Kitsune of Subscriptions');
    expect(q('boss-desc')!.textContent).toContain('many tails');
    expect(q('boss-taunt')!.textContent).toContain('cancelled');
  });

  it('draws the Waste Oni and no description for an unknown boss name', async () => {
    const data = budgeted();
    data.game.boss = { ...data.game.boss!, name: 'Custom' };
    const { q, root } = await render(data);
    expect(q('boss-name')!.textContent).toBe('Custom');
    expect(root.querySelector('app-boss-art')!.getAttribute('data-boss')).toBe('Waste Oni');
    expect(q('boss-desc')).toBeNull();
  });

  it('shows 1 day left in singular and 0 on the last day', async () => {
    const one = await render(budgeted(), '2026-11-29T12:00:00');
    expect(one.q('days-left')!.textContent).toContain('1 day left');
    TestBed.resetTestingModule();
    const zero = await render(budgeted(), '2026-11-30T12:00:00');
    expect(zero.q('days-left')!.textContent).toContain('0 days left');
  });

  describe('past bosses', () => {
    it('lists earlier bosses newest first with their rewards', async () => {
      const data = budgeted();
      data.game.pastBosses = [
        { month: '2026-09', name: 'Waste Oni', maxHp: 600, defeated: true, rewardItem: 'lantern' },
        { month: '2026-10', name: 'Waste Oni', maxHp: 600, defeated: false, rewardItem: 'mask' },
      ];
      const { root, q } = await render(data);
      const cards = root.querySelectorAll('[data-testid="past-bosses"] .past-boss');
      expect(cards[0].textContent).toContain('2026-10');
      expect(cards[0].textContent).toContain('Escaped');
      expect(q('past-2026-09')!.textContent).toContain('Defeated · Paper lantern');
    });

    it('shows every boss that was not met as a silhouette without its name', async () => {
      const data = budgeted();
      data.game.pastBosses = [
        { month: '2026-08', name: 'tanuki', maxHp: 500, defeated: true, rewardItem: 'mask' },
        { month: '2026-09', name: 'Custom', maxHp: 500, defeated: false, rewardItem: 'bell' },
      ];
      const { root } = await render(data);
      const silhouettes = root.querySelectorAll('[data-testid="unmet-boss"]');
      // 12 bosses minus tanuki and the Waste Oni of the fight; a custom name hides nobody.
      expect(silhouettes.length).toBe(10);
      expect(silhouettes[0].textContent).toContain('???');
      const html = [...silhouettes].map((s) => s.innerHTML).join('');
      for (const name of ['Kappa', 'Kitsune', 'Baku', 'kappa', 'nurikabe']) {
        expect(html).not.toContain(name);
      }
      expect(silhouettes[0].querySelector('app-boss-art')).toBeNull();
    });

    it('keeps the no-past message while no boss was met and still shows silhouettes', async () => {
      const { q, root } = await render(budgeted());
      expect(q('past-bosses')!.textContent).toContain('No earlier bosses yet.');
      expect(root.querySelectorAll('[data-testid="unmet-boss"]').length).toBe(11);
    });

    it('shows the art and the translated name of every past boss, also the old Waste Oni', async () => {
      const data = budgeted();
      data.game.pastBosses = [
        { month: '2026-08', name: 'Waste Oni', maxHp: 600, defeated: true, rewardItem: 'lantern' },
        { month: '2026-09', name: 'tanuki', maxHp: 600, defeated: true, rewardItem: 'crown' },
        { month: '2026-10', name: 'Custom', maxHp: 600, defeated: false, rewardItem: 'mask' },
      ];
      const { q } = await render(data);
      const art = (month: string) => q(`past-${month}`)!.querySelector('app-boss-art')!;
      expect(art('2026-08').getAttribute('data-boss')).toBe('Waste Oni');
      expect(art('2026-08').getAttribute('data-season')).toBe('summer');
      expect(q('past-2026-08')!.textContent).toContain('Waste Oni');
      expect(art('2026-09').getAttribute('data-boss')).toBe('tanuki');
      expect(art('2026-09').getAttribute('data-season')).toBe('autumn');
      expect(q('past-2026-09')!.textContent).toContain('Tanuki of Impulse Buys');
      expect(q('past-2026-10')!.textContent).toContain('Custom');
      expect(art('2026-10').getAttribute('data-boss')).toBe('Waste Oni');
    });

    it('says so when there are none', async () => {
      const { q } = await render(budgeted());
      expect(q('past-bosses')!.textContent).toContain('No earlier bosses yet.');
    });
  });
});

describe('BossView in German', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  it('shows German texts and item names', async () => {
    const { q, fixture } = await render(budgeted());
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(q('days-left')!.textContent).toBe('noch 25 Tage');
    expect(q('hp-text')!.textContent).toMatch(/ \/ 600 LP$/);
    expect(q('reward')!.textContent).toContain('Papierlaterne');
    expect(q('lead')!.textContent).toContain('vor dem Plan');
  });
});

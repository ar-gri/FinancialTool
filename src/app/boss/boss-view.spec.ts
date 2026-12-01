import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StoreData } from '../data/model';
import { SEED_ENABLED } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { NOW } from '../game/game';
import { BossView } from './boss-view';

function budgeted(): StoreData {
  const d = emptyData();
  d.categories = [{ id: 'c', name: 'Rent', icon: 'x', color: '#000', monthlyLimitCents: 240000 }];
  d.game.boss = {
    month: '2026-11',
    name: 'Waste Oni',
    maxHp: 600,
    hp: 600,
    rewardItem: 'bell',
    startedOn: '2026-11-01',
  };
  return d;
}

async function render(stored: StoreData, now = '2026-11-05T12:00:00') {
  const bridge: StorageBridge = {
    seed: false,
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: STORAGE, useValue: bridge },
      { provide: SEED_ENABLED, useValue: false },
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

describe('BossView', () => {
  it('asks for a budget when there is no boss', async () => {
    const { q } = await render(emptyData());
    expect(q('no-boss')).not.toBeNull();
    expect(q('no-boss')!.querySelector('a')!.getAttribute('href')).toBe('/budgets');
    expect(q('boss-card')).toBeNull();
  });

  it('shows HP, days left, reward and the damage log', async () => {
    const data = budgeted();
    data.savingsTransfers = [{ id: 's', amountCents: 5000, date: '2026-11-03' }];
    const { q, root } = await render(data);
    expect(q('boss-name')!.textContent).toBe('Waste Oni');
    // 4 finished days at 80 € plus the 50 € transfer.
    expect(q('hp-text')!.textContent).toBe('230 / 600 HP');
    expect(q('days-left')!.textContent).toContain('25 days left');
    expect(q('reward')!.textContent).toContain('bell');
    expect(root.querySelector('[role=progressbar]')!.getAttribute('aria-valuenow')).toBe('230');
    const rows = root.querySelectorAll('.log-row');
    expect(rows.length).toBe(5);
    expect(rows[0].textContent).toContain('2026-11-04');
    expect(q('damage-log')!.textContent).toContain('Moved to savings');
    expect(q('stamp')).toBeNull();
  });

  it('shows the grayscale boss with the 撃破 stamp when defeated', async () => {
    const data = budgeted();
    data.savingsTransfers = [{ id: 's', amountCents: 100000, date: '2026-11-03' }];
    const { q, root } = await render(data);
    expect(root.querySelector('.boss')!.classList).toContain('defeated');
    expect(q('stamp')!.textContent).toBe('撃破');
    expect(q('hp-text')!.textContent).toBe('0 / 600 HP');
    expect(q('reward')!.textContent).toContain('unlocked');
  });

  it('shows 1 day left in singular and 0 on the last day', async () => {
    const one = await render(budgeted(), '2026-11-29T12:00:00');
    expect(one.q('days-left')!.textContent).toContain('1 day left');
    TestBed.resetTestingModule();
    const zero = await render(budgeted(), '2026-11-30T12:00:00');
    expect(zero.q('days-left')!.textContent).toContain('0 days left');
  });

  describe('strike', () => {
    const type = (root: HTMLElement, text: string) => {
      const input = root.querySelector<HTMLInputElement>('[data-testid="strike-amount"]')!;
      input.value = text;
      root.querySelector<HTMLButtonElement>('[data-testid="strike"]')!.click();
      return input;
    };

    it('moves the amount to savings and lowers HP', async () => {
      const { root, q, store, fixture } = await render(budgeted());
      // 4 finished days at 80 € leave 280 HP.
      expect(q('hp-text')!.textContent).toBe('280 / 600 HP');
      const input = type(root, '100,50');
      await fixture.whenStable();
      expect(store.savingsTransfers()).toEqual([
        expect.objectContaining({ amountCents: 10050, date: '2026-11-05' }),
      ]);
      expect(q('hp-text')!.textContent).toBe('180 / 600 HP');
      expect(q('damage-log')!.textContent).toContain('−100 HP');
      expect(input.value).toBe('');
    });

    it.each(['', '0', '-5', 'abc', '0,50'])('rejects "%s" and keeps HP', async (text) => {
      const { root, q, store, fixture } = await render(budgeted());
      type(root, text);
      await fixture.whenStable();
      expect(store.savingsTransfers()).toEqual([]);
      expect(q('strike-error')).not.toBeNull();
      expect(q('hp-text')!.textContent).toBe('280 / 600 HP');
    });

    it('defeats the boss when the strike exceeds the remaining HP, and then disables striking', async () => {
      const { root, q, store, fixture } = await render(budgeted());
      type(root, '5000');
      await fixture.whenStable();
      expect(q('hp-text')!.textContent).toBe('0 / 600 HP');
      expect(q('stamp')).not.toBeNull();
      expect(store.game().ownedItems).toEqual(['bell']);
      expect(q('strike')!.hasAttribute('disabled')).toBe(true);
    });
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
      expect(q('past-2026-09')!.textContent).toContain('撃破 · lantern');
    });

    it('says so when there are none', async () => {
      const { q } = await render(budgeted());
      expect(q('past-bosses')!.textContent).toContain('No earlier bosses yet.');
    });
  });
});

describe('BossView in German', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  it('shows German headings, days left and strike error', async () => {
    const { root, q, fixture } = await render(budgeted());
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(root.querySelector('h2.label')?.textContent).toBe('ANGRIFF');
    expect(q('days-left')!.textContent).toBe('noch 25 Tage');
    expect(q('hp-text')!.textContent).toMatch(/ \/ 600 LP$/);
    q('strike')!.click();
    fixture.detectChanges();
    expect(q('strike-error')!.textContent).toContain('Gib mindestens 1 €');
  });
});

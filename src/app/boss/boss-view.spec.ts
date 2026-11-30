import { TestBed } from '@angular/core/testing';
import { StoreData } from '../data/model';
import { SEED_ENABLED } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { NOW } from '../game/game';
import { BossView } from './boss-view';

function budgeted(): StoreData {
  const d = emptyData();
  d.categories = [{ id: 'c', name: 'Rent', icon: 'x', color: '#000', monthlyLimitCents: 240000 }];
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
});

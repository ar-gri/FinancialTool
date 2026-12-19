import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StoreData } from '../data/model';
import { seedData } from '../data/test-data';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { NOW } from '../game/game';
import { closestToDone, questStatuses } from '../game/quests';
import { MonthStrip } from './month-strip';

async function render(stored: StoreData) {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: bridge },
      { provide: NOW, useValue: () => new Date('2026-11-20T12:00:00') },
      provideRouter([]),
    ],
  });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(MonthStrip);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const q = (id: string) => root.querySelector<HTMLAnchorElement>(`[data-testid="${id}"]`);
  return { store, root, q };
}

function seeded(): StoreData {
  const d = structuredClone(seedData());
  d.goals = [
    { id: 'a', name: 'Bike', targetCents: 100000, targetDate: null },
    { id: 'b', name: 'Trip', targetCents: 100000, targetDate: null },
    { id: 'c', name: 'Done', targetCents: 1000, targetDate: null },
  ];
  d.savingsTransfers = [
    { id: 't1', amountCents: 25000, date: '2026-11-03', goalId: 'a' },
    { id: 't2', amountCents: 60000, date: '2026-11-03', goalId: 'b' },
    { id: 't3', amountCents: 1000, date: '2026-11-03', goalId: 'c' },
  ];
  return d;
}

describe('MonthStrip', () => {
  it('shows boss HP and links to the boss view', async () => {
    const { store, q } = await render(seeded());
    const boss = store.game().boss!;
    expect(q('strip-boss')?.getAttribute('href')).toBe('/boss-battle');
    expect(q('strip-boss-hp')?.textContent?.trim()).toBe(`${boss.hp} / ${boss.maxHp} HP`);
    expect(
      q('strip-boss')?.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow'),
    ).toBe(String(boss.hp));
  });

  it('shows the unfinished goal that is furthest along and links to goals', async () => {
    const { q } = await render(seeded());
    expect(q('strip-goal')?.getAttribute('href')).toBe('/goals');
    expect(q('strip-goal')?.textContent).toContain('Trip');
    expect(q('strip-goal-percent')?.textContent?.trim()).toBe('60%');
  });

  it('shows the quest closest to done and links to quests', async () => {
    const data = seeded();
    const { store, q } = await render(data);
    const expected = closestToDone(questStatuses(store.data(), '2026-11-20'));
    if (expected) {
      expect(q('strip-quest')?.getAttribute('href')).toBe('/quests');
      expect(q('strip-quest-progress')?.textContent?.trim()).toBe(
        `${expected.current} / ${expected.target}`,
      );
    } else {
      expect(q('strip-quest-empty')?.getAttribute('href')).toBe('/quests');
    }
  });

  it('turns every part into a friendly prompt before anything exists', async () => {
    const { q, root } = await render(emptyData());
    expect(q('strip-boss-empty')?.getAttribute('href')).toBe('/boss-battle');
    expect(q('strip-quest-empty')?.getAttribute('href')).toBe('/quests');
    expect(q('strip-goal-empty')?.getAttribute('href')).toBe('/goals');
    expect(root.querySelector('[data-testid=strip-boss]')).toBeNull();
    expect(root.querySelector('[data-testid=strip-goal]')).toBeNull();
  });

  it('falls back to a finished goal when all goals are done', async () => {
    const d = emptyData();
    d.goals = [{ id: 'c', name: 'Done', targetCents: 1000, targetDate: null }];
    d.savingsTransfers = [{ id: 't', amountCents: 1000, date: '2026-11-03', goalId: 'c' }];
    const { q } = await render(d);
    expect(q('strip-goal')?.textContent).toContain('Done');
    expect(q('strip-goal-percent')?.textContent?.trim()).toBe('100%');
  });
});

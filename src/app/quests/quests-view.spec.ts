import { TestBed } from '@angular/core/testing';
import { StoreData, Transaction } from '../data/model';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { NOW } from '../game/game';
import { QuestsView } from './quests-view';

const tx = (date: string, over: Partial<Transaction> = {}): Transaction => ({
  id: date + (over.id ?? ''),
  amountCents: 100,
  categoryId: 'x',
  date,
  note: '',
  source: 'manual',
  ...over,
});

async function render(stored: StoreData) {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: bridge },
      { provide: NOW, useValue: () => new Date('2026-11-26T12:00:00') },
    ],
  });
  await TestBed.inject(Store).init();
  const fixture = TestBed.createComponent(QuestsView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const q = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  return { root, q, fixture };
}

describe('QuestsView grouping', () => {
  beforeEach(() => localStorage.removeItem('quests.stamped'));

  it('highlights the quest closest to done and shows what is left', async () => {
    const stored = {
      ...emptyData(),
      categories: [{ id: 'x', name: 'Food', icon: 'x', color: '#fff', monthlyLimitCents: 300000 }],
      transactions: [tx('2026-11-23'), tx('2026-11-24'), tx('2026-11-26')],
    };
    const { q } = await render(stored);
    expect(q('quest-next').textContent).toContain('Five in a row');
    expect(q('quest-next').textContent).toContain('2 to go');
  });

  it('collapses done quests and stamps them only on the first visit', async () => {
    const stored = emptyData();
    stored.game.completedQuests = ['log-5-days'];
    const first = await render(stored);
    expect(first.q('quest-log-5-days')).toBeNull();
    first.q('done-toggle-once').click();
    first.fixture.detectChanges();
    expect(first.q('quest-log-5-days').classList).toContain('stamp');
    TestBed.resetTestingModule();
    const again = await render(stored);
    again.q('done-toggle-once').click();
    again.fixture.detectChanges();
    expect(again.q('quest-log-5-days').classList).not.toContain('stamp');
  });
});

describe('QuestsView', () => {
  it('shows an empty week, open quests and locked badges for a new user', async () => {
    const { root, q } = await render(emptyData());
    expect(q('streak-count').textContent).toContain('0 days');
    expect(root.querySelectorAll('.day').length).toBe(7);
    expect(root.querySelectorAll('.day.kept').length).toBe(0);
    expect(root.querySelectorAll('[role=progressbar]').length).toBe(11);
    expect(root.querySelectorAll('.badge.locked').length).toBe(6);
  });

  it('groups quests into weekly, monthly and long-term and shows the time left', async () => {
    const { root, q } = await render(emptyData());
    const sections = Array.from(root.querySelectorAll('h3.label')).map((h) =>
      h.textContent?.trim(),
    );
    expect(sections).toEqual(['Weekly', 'Monthly', 'Long-term']);
    // 2026-11-26 is a Thursday: the week ends in 3 days, the month in 4.
    expect(q('left-calm-days').textContent).toContain('3 days left');
    expect(q('left-perfect-month').textContent).toContain('4 days left');
    expect(root.querySelector('[data-testid="left-hat-trick"]')).toBeNull();
    expect(q('quest-hat-trick')).toBeTruthy();
  });

  it('marks days within the daily pace in the Mon–Sun week, shows quest progress and unlocked badges', async () => {
    const stored = {
      ...emptyData(),
      categories: [{ id: 'x', name: 'Food', icon: 'x', color: '#fff', monthlyLimitCents: 300000 }],
      transactions: [tx('2026-11-23'), tx('2026-11-24'), tx('2026-11-26')],
    };
    const { root, q } = await render(stored);
    expect(q('streak-count').textContent).toContain('3 days');
    expect(q('week-Tue').classList).toContain('kept');
    expect(q('week-Thu').classList).toContain('today');
    expect(q('week-Fri').classList).toContain('future');
    const quest = q('quest-log-5-days');
    expect(quest.textContent).toContain('3 / 5');
    expect(quest.querySelector<HTMLElement>('.fill')!.style.width).toBe('60%');
    expect(q('badge-first-log').classList).not.toContain('locked');
    expect(root.querySelectorAll('.badge.locked').length).toBe(5);
  });
});

describe('QuestsView in German', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  it('shows the German heading, quest name, week day and badge texts', async () => {
    const { root, q, fixture } = await render(emptyData());
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(root.querySelector('h2.label')?.textContent).toBe('QUESTS');
    expect(q('quest-log-5-days').textContent).toContain('Fünf am Stück');
    expect(q('quest-log-5-days').textContent).toContain('+');
    expect(q('week-Tue').textContent).toContain('Di');
    expect(q('badge-first-log').textContent).toContain('Erfasse deine erste Ausgabe.');
    expect(root.querySelectorAll('h2.label')[1].textContent).toBe('ABZEICHEN');
  });

  it('shows the empty state in German', async () => {
    const { q, fixture } = await render(emptyData());
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(q('quests-empty').textContent).toContain(
      'Füge eine Ausgabe hinzu oder synchronisiere deine Bank, um deine Serie zu starten und Quests freizuschalten.',
    );
    expect(q('empty-cta').textContent).toContain('Erste Ausgabe hinzufügen');
  });
});

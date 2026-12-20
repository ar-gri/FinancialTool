import { TestBed } from '@angular/core/testing';
import { Category, StoreData, Transaction } from '../data/model';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { AnnualView } from './annual-view';

const cat = (id: string, limit: number | null): Category => ({
  id,
  name: id,
  icon: id[0],
  color: '#abc',
  monthlyLimitCents: limit,
});
const tx = (id: string, categoryId: string, date: string, amountCents: number): Transaction => ({
  id,
  categoryId,
  date,
  amountCents,
  note: '',
  source: 'manual',
});

function data(transactions: Transaction[], categories: Category[]): StoreData {
  return {
    version: 1,
    categories,
    transactions,
    recurring: [],
    game: {
      xp: 0,
      level: 1,
      goldEarned: 0,
      boughtItems: [],
      goldBase: 0,
      goldPaid: {},
      streakDays: 0,
      completedQuests: [],
      badges: [],
      ownedItems: [],
      equipped: { head: null, face: null, neck: null },
      boss: null,
    },
    settings: { monthlyBudgetCents: 0 },
  };
}

async function render(stored: StoreData, language?: 'en' | 'de') {
  if (language) stored = { ...stored, settings: { ...stored.settings, language } };
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [{ provide: STORAGE, useValue: bridge }],
  });
  await TestBed.inject(Store).init();
  const fixture = TestBed.createComponent(AnnualView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const text = (id: string) =>
    root.querySelector(`[data-testid=${id}]`)!.textContent!.replace(/\s/g, ' ').trim();
  const click = async (id: string) => {
    root.querySelector<HTMLElement>(`[data-testid=${id}]`)!.click();
    await fixture.whenStable();
  };
  return { fixture, root, text, click };
}

describe('AnnualView', () => {
  it('shows German texts and month labels when the language is German', async () => {
    const { root, text } = await render(data([], [cat('food', 1000)]), 'de');
    expect(root.querySelector('.section-title')!.textContent).toBe('Nach Kategorie');
    expect(root.querySelector('app-stat .label')!.textContent).toBe('GESAMT');
    expect(text('empty')).toMatch(
      /^\d{4} wurde nichts gebucht\. Hier ist es ganz still\. ?Ausgabe hinzufügen$/,
    );
    expect(root.querySelector('[data-testid=prev-year]')!.getAttribute('aria-label')).toBe(
      'Vorheriges Jahr',
    );
    const labels = [...root.querySelectorAll('.labels span')].map((s) => s.textContent);
    expect(labels[2]).toBe('Mär');
    expect(labels[4]).toBe('Mai');
    expect(root.querySelector('[data-testid=chart]')!.getAttribute('aria-label')).toContain(
      'Ausgaben pro Monat: Jan',
    );
  });

  const year = new Date().getFullYear();
  const month = new Date().getMonth() + 1;
  const categories = [cat('food', 20000), cat('fun', 10000)];

  it('shows total, average over elapsed months and the monthly budget', async () => {
    const { text } = await render(
      data([tx('1', 'food', `${year}-01-10`, 100000 * month)], categories),
    );
    expect(text('year')).toBe(String(year));
    expect(text('total')).toBe(`${(month * 1000).toLocaleString('de-DE')} €`);
    expect(text('average')).toBe('1.000 €');
    expect(text('budget')).toContain('300');
  });

  it('changes the year and shows zeros for a year without transactions', async () => {
    const { text, click } = await render(
      data([tx('1', 'food', `${year}-01-10`, 5000)], categories),
    );
    await click('prev-year');
    expect(text('year')).toBe(String(year - 1));
    expect(text('total')).toBe('0 €');
    expect(text('average')).toBe('0 €');
    await click('next-year');
    await click('next-year');
    expect(text('year')).toBe(String(year + 1));
    expect(text('average')).toBe('0 €');
  });

  it('draws a bar per past or current month, highlights the current one and skips future ones', async () => {
    const { root } = await render(data([tx('1', 'food', `${year}-01-10`, 5000)], categories));
    const bars = root.querySelectorAll('[data-testid=bar]');
    expect(bars).toHaveLength(month);
    expect(bars[month - 1].classList).toContain('current');
    expect(root.querySelectorAll('.current')).toHaveLength(1);
    expect(root.querySelectorAll('.labels span')).toHaveLength(12);
  });

  it('renders months without spend as a minimal bar', async () => {
    const { root } = await render(data([tx('1', 'food', `${year}-01-10`, 5000)], categories));
    const bars = [...root.querySelectorAll<HTMLElement>('[data-testid=bar]')];
    expect(bars[0].classList).not.toContain('minimal');
    if (month > 1) expect(bars[1].classList).toContain('minimal');
  });

  it('shows no bars in a future year and every month minimal in an empty past year', async () => {
    const { root, click } = await render(data([], categories));
    await click('next-year');
    expect(root.querySelectorAll('[data-testid=bar]')).toHaveLength(0);
    await click('prev-year');
    await click('prev-year');
    const bars = [...root.querySelectorAll('[data-testid=bar]')];
    expect(bars).toHaveLength(12);
    expect(bars.every((b) => b.classList.contains('minimal'))).toBe(true);
  });

  it('draws the budget line only when a budget exists', async () => {
    const withBudget = await render(data([], categories));
    expect(withBudget.root.querySelector('[data-testid=budget-line]')).not.toBeNull();
    TestBed.resetTestingModule();
    const without = await render(data([], [cat('food', null)]));
    expect(without.root.querySelector('[data-testid=budget-line]')).toBeNull();
  });

  it('shows a past year with the budget it had and marks a change per month', async () => {
    // 300 € up to and including March of last year, 500 € from April on.
    const changed: Category = {
      ...cat('food', 50000),
      limitHistory: [{ until: `${year - 1}-03`, limitCents: 30000 }],
    };
    const { root, text, click } = await render(data([], [changed]));
    expect(text('budget')).toContain('500');
    expect(root.querySelector('[data-testid=budget-line]')).not.toBeNull();
    expect(root.querySelectorAll('[data-testid=budget-mark]')).toHaveLength(0);

    await click('prev-year');
    expect(text('budget')).toContain('500');
    expect(root.querySelector('[data-testid=budget-line]')).toBeNull();
    const marks = [...root.querySelectorAll<HTMLElement>('[data-testid=budget-mark]')];
    expect(marks).toHaveLength(12);
    expect(marks[2].title).toContain('300');
    expect(marks[3].title).toContain('500');
    expect(parseFloat(marks[2].style.bottom)).toBeLessThan(parseFloat(marks[3].style.bottom));

    await click('prev-year');
    expect(text('budget')).toContain('300');
    expect(root.querySelector('[data-testid=budget-line]')).not.toBeNull();
  });

  it('lists categories with share and amount and groups small ones as Other', async () => {
    const cats = ['big', 'a', 'b'].map((id) => cat(id, null));
    const { root } = await render(
      data(
        [
          tx('1', 'big', `${year}-01-10`, 96000),
          tx('2', 'a', `${year}-01-11`, 2000),
          tx('3', 'b', `${year}-01-12`, 2000),
        ],
        cats,
      ),
    );
    const rows = [...root.querySelectorAll<HTMLElement>('[data-testid=category-row]')];
    expect(rows.map((r) => r.querySelector('.row-name')!.textContent)).toEqual(['big', 'Other']);
    expect(rows[0].querySelector('[data-testid=row-share]')!.textContent).toBe('96%');
    expect(rows[1].querySelector('[data-testid=row-share]')!.textContent).toBe('4%');
    expect(rows[1].querySelector('.row-amount')!.textContent).toContain('40');
  });

  it('shows an empty note instead of the category list for a year without spend', async () => {
    const { root } = await render(data([], categories));
    expect(root.querySelectorAll('[data-testid=category-row]')).toHaveLength(0);
    expect(root.querySelector('[data-testid=empty]')).not.toBeNull();
  });

  it('describes every month in the chart label for screen readers', async () => {
    const { root } = await render(data([tx('1', 'food', `${year}-01-10`, 5000)], categories));
    const label = root.querySelector('[data-testid=chart]')!.getAttribute('aria-label')!;
    expect(label).toContain('Jan 50');
    expect(label).toContain('(current month)');
    expect(label.split(', ')).toHaveLength(12);
  });

  describe('comparison', () => {
    const now = new Date();
    const key = (offset: number) => {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 15);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-15`;
    };
    const diffs = (root: HTMLElement) =>
      [...root.querySelectorAll('[data-testid=compare-diff]')].map((e) =>
        e.textContent!.replace(/\s+/g, ' ').trim(),
      );
    const stored = data(
      [
        tx('1', 'food', key(0), 15000),
        tx('2', 'food', key(-1), 10000),
        tx('3', 'food', key(-2), 4000),
      ],
      categories,
    );

    it('shows the difference to the previous month as amount and percent', async () => {
      const { root } = await render(stored);
      expect(root.querySelectorAll('[data-testid=compare-row]')).toHaveLength(1);
      expect(diffs(root)[0]).toMatch(/^\+.*50.*\(\+50%\)$/);
    });

    it('switches the reference to the three-month average', async () => {
      const { root, click } = await render(stored);
      await click('ref-average3');
      // Only two earlier months have data: (10000 + 4000) / 2 = 7000, so +8000 or +114%.
      expect(diffs(root)[0]).toMatch(/\+.*80.*\(\+114%\)$/);
      expect(root.querySelector('[data-testid=ref-average3]')!.getAttribute('aria-pressed')).toBe(
        'true',
      );
      await click('ref-previous');
      expect(diffs(root)[0]).toContain('+50%');
    });

    it('says so when the reference has no data', async () => {
      const { root } = await render(data([tx('1', 'food', key(0), 5000)], categories));
      expect(diffs(root)[0]).toBe('no earlier data');
    });
  });
});

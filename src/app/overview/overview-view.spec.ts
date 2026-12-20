import { Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Category, StoreData } from '../data/model';
import { seedData } from '../data/test-data';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { ComdirectSync } from '../comdirect/comdirect-sync';
import { COMDIRECT } from '../comdirect/comdirect-bridge';
import { OverviewView } from './overview-view';

async function render(stored: StoreData, extraProviders: Provider[] = []) {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [{ provide: STORAGE, useValue: bridge }, provideRouter([]), ...extraProviders],
  });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(OverviewView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const text = (testid: string) =>
    root.querySelector(`[data-testid=${testid}]`)?.textContent?.replace(/\s+/g, ' ').trim();
  return { store, fixture, root, text };
}

/** The budget is the sum of the limits: gives the first category the whole budget, the others none. */
function setBudget(data: StoreData, cents: number): void {
  data.categories.forEach((c, i) => (c.monthlyLimitCents = i === 0 && cents > 0 ? cents : null));
}

function withData(patch: (data: StoreData) => void): StoreData {
  const data = structuredClone(seedData());
  patch(data);
  return data;
}

// Numbers count up over 400 ms; these tests read the final value at once.
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('OverviewView', () => {
  describe('account balance', () => {
    it('is hidden until the bank delivered a balance', async () => {
      const { root } = await render(withData(() => {}));
      expect(root.querySelector('[data-testid=balance-card]')).toBeNull();
    });

    it('shows a dash while a bank is connectable but no balance has arrived', async () => {
      const { text } = await render(
        withData(() => {}),
        [{ provide: COMDIRECT, useValue: {} }],
      );
      expect(text('balance')).toBe('–');
    });

    it('shows the comdirect balance with cents, also when negative', async () => {
      const { fixture, text, root } = await render(withData(() => {}));
      const sync = TestBed.inject(ComdirectSync) as unknown as {
        balance: { set(v: number): void };
      };
      sync.balance.set(123456);
      fixture.detectChanges();
      expect(text('balance')).toBe('1.234,56 €');
      sync.balance.set(-5000);
      fixture.detectChanges();
      expect(text('balance')).toBe('-50,00 €');
      expect(root.querySelector('[data-testid=balance]')?.classList).toContain('negative');
    });
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  describe('pocket money', () => {
    const pocket = [
      { id: 'a', name: 'Anna', amountCents: 2000 },
      { id: 'b', name: 'Ben', amountCents: 1500 },
    ];

    it('counts the total as spent and takes it off the remaining budget', async () => {
      const { text } = await render(
        withData((d) => {
          setBudget(d, 200000);
          d.transactions = [];
          d.pocketMoney = pocket;
        }),
      );
      expect(text('spent')).toBe('35 €');
      expect(text('budget')).toBe('2.000 €');
      expect(text('remaining')).toBe('1.965 €');
    });

    it('shows one pocket money row and a donut segment, even without expenses', async () => {
      const { root, text } = await render(
        withData((d) => {
          setBudget(d, 200000);
          d.transactions = [];
          d.pocketMoney = pocket;
        }),
      );
      expect(root.querySelector('[data-testid=empty]')).toBeNull();
      expect(text('pocket-spent')).toBe('35 €');
      expect(root.querySelectorAll('[data-testid=donut-segment]').length).toBe(1);
    });

    it('shows no pocket money row without entries', async () => {
      const { root } = await render(withData(() => undefined));
      expect(root.querySelector('[data-testid=pocket-row]')).toBeNull();
    });

    it('updates when an entry is added', async () => {
      const { store, fixture, text } = await render(
        withData((d) => {
          setBudget(d, 200000);
          d.transactions = [];
        }),
      );
      expect(text('spent')).toBe('0 €');
      store.addPocketMoney('Anna', 2000);
      fixture.detectChanges();
      expect(text('spent')).toBe('20 €');
    });
  });

  describe('pocket money spends', () => {
    const pocket = [{ id: 'a', name: 'Anna', amountCents: 2000 }];
    const type = (root: HTMLElement, testid: string, value: string, index = 0) => {
      const input = root.querySelectorAll<HTMLInputElement>(`[data-testid=${testid}]`)[index];
      input.value = value;
    };

    it('shows no card without pocket money', async () => {
      const { root } = await render(withData(() => undefined));
      expect(root.querySelector('[data-testid=pocket-card]')).toBeNull();
    });

    it('lists every person while collapsed and hides entries and the form', async () => {
      const { root } = await render(
        withData((d) => {
          d.pocketMoney = [
            { id: 'a', name: 'Anna', amountCents: 2000 },
            { id: 'b', name: 'Ben', amountCents: 3000 },
          ];
          d.pocketSpends = [];
        }),
      );
      const people = root.querySelectorAll('[data-testid=pocket-person]');
      expect(people.length).toBe(2);
      expect(people[0].closest('[hidden]')).toBeNull();
      for (const form of root.querySelectorAll('.pocket-form')) {
        expect(form.closest('[hidden]')).not.toBeNull();
      }
    });

    it('opens each person on their own, with spent amount and spend form inside', async () => {
      const { root, fixture } = await render(
        withData((d) => {
          d.pocketMoney = [
            { id: 'a', name: 'Anna', amountCents: 2000 },
            { id: 'b', name: 'Ben', amountCents: 3000 },
          ];
          d.pocketSpends = [
            { id: 's1', amountCents: 500, date: '2026-11-05', pocketId: 'b', note: 'X' },
          ];
        }),
      );
      const toggles = root.querySelectorAll<HTMLElement>('[data-testid=pocket-person-toggle]');
      const details = root.querySelectorAll<HTMLElement>('[data-testid=pocket-person-details]');
      toggles[1].click();
      fixture.detectChanges();
      expect(details[0].hidden).toBe(true);
      expect(details[1].hidden).toBe(false);
      expect(toggles[0].getAttribute('aria-expanded')).toBe('false');
      expect(toggles[1].getAttribute('aria-expanded')).toBe('true');
      expect(details[1].querySelector('[data-testid=pocket-summary]')!.textContent).toMatch(
        /^\s*5\s€ spent of 30\s€/,
      );
      expect(details[1].querySelector('[data-testid=pocket-spend]')).not.toBeNull();
      expect(details[1].querySelector('.pocket-form')).not.toBeNull();
      expect(details[0].querySelector('[data-testid=pocket-spend]')).toBeNull();
      toggles[0].click();
      toggles[1].click();
      fixture.detectChanges();
      expect(details[0].hidden).toBe(false);
      expect(details[1].hidden).toBe(true);
    });

    it('takes a spend from the chosen person only', async () => {
      const { store, fixture, root } = await render(
        withData((d) => {
          d.pocketMoney = [
            { id: 'a', name: 'Anna', amountCents: 2000 },
            { id: 'b', name: 'Ben', amountCents: 3000 },
          ];
          d.pocketSpends = [];
        }),
      );
      const lefts = () =>
        Array.from(root.querySelectorAll('[data-testid=pocket-person]')).map((r) =>
          `${r.querySelector('[data-testid=pocket-person-name]')!.textContent} ${r.querySelector('[data-testid=pocket-person-left]')!.textContent}`.replace(
            /\s/g,
            ' ',
          ),
        );
      expect(lefts()).toEqual(['Anna 20 €', 'Ben 30 €']);
      type(root, 'pocket-spend-note-input', 'Game X', 1);
      type(root, 'pocket-spend-amount-input', '7,50', 1);
      root.querySelectorAll<HTMLElement>('[data-testid=pocket-spend-add]')[1].click();
      fixture.detectChanges();
      expect(lefts()).toEqual(['Anna 20 €', 'Ben 22,50 €']);
      expect(store.pocketSpends()[0].pocketId).toBe('b');
      const details = root.querySelectorAll('[data-testid=pocket-person-details]');
      expect(details[0].querySelector('[data-testid=pocket-spend]')).toBeNull();
      expect(details[1].querySelector('[data-testid=pocket-spend]')).not.toBeNull();
    });

    it('lowers the pocket money left when a spend is added, without touching transactions', async () => {
      const { store, fixture, root, text } = await render(
        withData((d) => {
          d.pocketMoney = pocket;
          d.pocketSpends = [];
        }),
      );
      const transactionCount = store.transactions().length;
      expect(text('pocket-left')).toBe('20 €');
      type(root, 'pocket-spend-amount-input', '7,50');
      type(root, 'pocket-spend-note-input', 'Game X');
      root.querySelector<HTMLElement>('[data-testid=pocket-spend-add]')!.click();
      fixture.detectChanges();
      expect(text('pocket-left')).toBe('12,50 €');
      expect(text('pocket-spend-note')).toBe('Game X');
      expect(store.pocketSpends()[0]).toMatchObject({ amountCents: 750, date: '2026-11-26' });
      expect(store.transactions().length).toBe(transactionCount);
    });

    it('puts the reason before the amount in the spend form', async () => {
      const { root } = await render(withData((d) => (d.pocketMoney = pocket)));
      const form = root.querySelector('.pocket-form')!;
      const order = Array.from(form.querySelectorAll('input')).map((i) =>
        i.getAttribute('data-testid'),
      );
      expect(order).toEqual(['pocket-spend-note-input', 'pocket-spend-amount-input']);
    });

    it('rejects a spend without a reason and shows the missing field', async () => {
      const { store, fixture, root } = await render(withData((d) => (d.pocketMoney = pocket)));
      type(root, 'pocket-spend-amount-input', '7,50');
      root.querySelector<HTMLElement>('[data-testid=pocket-spend-add]')!.click();
      fixture.detectChanges();
      expect(root.querySelector('[data-testid=pocket-spend-note-error]')).not.toBeNull();
      expect(root.querySelector('[data-testid=pocket-spend-error]')).toBeNull();
      expect(store.pocketSpends()).toEqual([]);
    });

    it('rejects a spend without an amount and shows the missing field', async () => {
      const { store, fixture, root } = await render(withData((d) => (d.pocketMoney = pocket)));
      type(root, 'pocket-spend-note-input', 'Game X');
      root.querySelector<HTMLElement>('[data-testid=pocket-spend-add]')!.click();
      fixture.detectChanges();
      expect(root.querySelector('[data-testid=pocket-spend-error]')).not.toBeNull();
      expect(root.querySelector('[data-testid=pocket-spend-note-error]')).toBeNull();
      expect(store.pocketSpends()).toEqual([]);
    });

    it('rejects an invalid amount', async () => {
      const { store, fixture, root } = await render(withData((d) => (d.pocketMoney = pocket)));
      type(root, 'pocket-spend-note-input', 'Game X');
      type(root, 'pocket-spend-amount-input', 'abc');
      root.querySelector<HTMLElement>('[data-testid=pocket-spend-add]')!.click();
      fixture.detectChanges();
      expect(root.querySelector('[data-testid=pocket-spend-error]')).not.toBeNull();
      expect(store.pocketSpends()).toEqual([]);
    });

    it('counts only the selected month and removes a spend', async () => {
      const { store, fixture, root, text } = await render(
        withData((d) => {
          d.pocketMoney = pocket;
          d.pocketSpends = [
            { id: 's1', amountCents: 500, date: '2026-11-05', note: 'Sticker' },
            { id: 's2', amountCents: 900, date: '2026-10-05', note: 'Old' },
          ];
        }),
      );
      expect(text('pocket-left')).toBe('15 €');
      expect(root.querySelectorAll('[data-testid=pocket-spend]').length).toBe(1);
      root.querySelector<HTMLElement>('[data-testid=pocket-spend-remove]')!.click();
      fixture.detectChanges();
      expect(text('pocket-left')).toBe('20 €');
      expect(store.pocketSpends().map((s) => s.id)).toEqual(['s2']);
    });

    it('adds no carry-over in months before December 2026', async () => {
      const { root, text } = await render(
        withData((d) => {
          d.pocketMoney = pocket;
          d.pocketSpends = [];
        }),
      );
      expect(text('pocket-left')).toBe('20 €');
      expect(root.querySelector('[data-testid=pocket-carry]')).toBeNull();
    });

    it('adds the leftover from December 2026 on to January 2027', async () => {
      vi.setSystemTime(new Date('2027-01-15T12:00:00'));
      const { text } = await render(
        withData((d) => {
          setBudget(d, 200000);
          d.transactions = [];
          d.pocketMoney = pocket;
          d.pocketSpends = [
            { id: 's1', amountCents: 1500, date: '2026-12-05', pocketId: 'a', note: '' },
            { id: 's2', amountCents: 300, date: '2027-01-05', pocketId: 'a', note: '' },
          ];
        }),
      );
      expect(text('pocket-left')).toBe('22 €');
      expect(text('pocket-person-left')).toBe('22 €');
      expect(text('pocket-summary')).toBe('3 € spent of 25 € this month.');
      expect(text('pocket-carry')).toBe('Includes 5 € left over from last month.');
      expect(text('spent')).toBe('20 €');
    });

    it('shows how much it is over when more was spent than the month gives', async () => {
      const { root, text } = await render(
        withData((d) => {
          d.pocketMoney = pocket;
          d.pocketSpends = [{ id: 's1', amountCents: 2500, date: '2026-11-05', note: '' }];
        }),
      );
      expect(text('pocket-left')).toBe('5 €');
      expect(root.querySelector('[data-testid=pocket-card]')!.textContent).toContain('OVER');
    });
  });

  it('keeps fixed-category spend out of the forecast average', async () => {
    const { text } = await render(
      withData((d) => {
        setBudget(d, 100000000);
        d.recurring = [];
        d.transactions = [
          {
            id: 'r',
            amountCents: 100000,
            categoryId: 'rent',
            date: '2026-11-01',
            note: '',
            source: 'import',
          },
        ];
      }),
    );
    expect(text('forecast-note')).toContain('0 € a day');
  });

  it('draws the forecast chart with the actual and the expected line', async () => {
    const { root } = await render(
      withData((d) => {
        setBudget(d, 100000000);
      }),
    );
    const chart = root.querySelector('[data-testid=forecast-chart]');
    expect(chart).not.toBeNull();
    expect(chart!.querySelectorAll('path.line')).toHaveLength(2);
    expect(chart!.querySelectorAll('[data-testid=line-chart-table] tbody tr')).toHaveLength(30);
  });

  it('chooses the chart category by buttons for up to 10 variable categories', async () => {
    const { root, fixture } = await render(
      withData((d) => {
        setBudget(d, 100000000);
      }),
    );
    expect(root.querySelector('[data-testid=forecast-chart-category]')).toBeNull();
    const all = root.querySelector('[data-testid=forecast-chart-all]')!;
    expect(all.getAttribute('aria-pressed')).toBe('true');
    const button = root.querySelector<HTMLElement>('[data-testid=forecast-chart-category-button]')!;
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  it('lists the category rows from most to least spent', async () => {
    const { root } = await render(seedData());
    const spent = [
      ...root.querySelectorAll('.rows .row:not([data-testid=pocket-row]) .row-spent'),
    ].map((e) => Number(e.textContent!.replace(/[^\d,]/g, '').replace(',', '.')));
    expect(spent.length).toBeGreaterThan(1);
    expect(spent).toEqual([...spent].sort((a, b) => b - a));
  });

  it('shows spent, budget and remaining for the month', async () => {
    const { text } = await render(
      withData((d) => {
        setBudget(d, 200000);
        d.transactions = d.transactions.slice(0, 2);
      }),
    );
    const spent = seedData()
      .transactions.slice(0, 2)
      .reduce((s, t) => s + t.amountCents, 0);
    expect(text('spent')).toContain('€');
    expect(text('budget')).toBe('2.000 €');
    expect(text('remaining')).toContain(
      new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format((200000 - spent) / 100),
    );
  });

  it('shows the overspend as a positive amount under an over-budget label', async () => {
    const { root, text } = await render(
      withData((d) => {
        setBudget(d, 1000);
      }),
    );
    expect(text('budget-left')).toMatch(/over budget$/);
    expect(text('remaining')).not.toContain('-');
    expect(root.querySelector('.bar')!.getAttribute('data-tone')).toBe('over');
  });

  it('says how much of the budget is left under the progress bar', async () => {
    const { root, text } = await render(withData((d) => setBudget(d, 100000000)));
    expect(text('budget-link')).toBe('of 1.000.000 € budget');
    expect(text('budget-left')).toMatch(/left$/);
    expect(root.querySelector('.bar')!.getAttribute('data-tone')).toBe('accent');
  });

  it('shows the balance and the budget in one card and the forecast in another', async () => {
    const { root } = await render(withData((d) => setBudget(d, 200000)));
    const cards = root.querySelectorAll(':scope > app-card');
    expect(cards).toHaveLength(2);
    expect(cards[0].querySelector('[data-testid=spent]')).not.toBeNull();
    expect(cards[0].querySelector('[data-testid=forecast]')).toBeNull();
    expect(cards[1].querySelector('[data-testid=forecast]')).not.toBeNull();
    expect(cards[1].querySelector('app-line-chart')).not.toBeNull();
  });

  describe('collapsible blocks', () => {
    const pocket = [{ id: 'a', name: 'Anna', amountCents: 2000 }];
    const click = (root: HTMLElement, id: string) =>
      root.querySelector<HTMLElement>(`[data-testid=${id}]`)!.click();
    const hidden = (root: HTMLElement, id: string) =>
      root.querySelector<HTMLElement>(`[data-testid=${id}]`)!.closest('[hidden]') !== null;

    it('collapses each person by default, keeps the header, and expands on tap', async () => {
      const { root, fixture, text } = await render(
        withData((d) => {
          d.pocketMoney = pocket;
          d.pocketSpends = [];
        }),
      );
      const toggle = root.querySelector('[data-testid=pocket-person-toggle]')!;
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(hidden(root, 'pocket-summary')).toBe(true);
      expect(text('pocket-left')).toBe('20 €');
      expect(text('pocket-person-left')).toBe('20 €');
      click(root, 'pocket-person-toggle');
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(hidden(root, 'pocket-summary')).toBe(false);
      expect(toggle.getAttribute('aria-controls')).toBe(
        root.querySelector('[data-testid=pocket-summary]')!.closest('.pocket-details')!.id,
      );
    });

    it('does not scroll when a person is collapsed', async () => {
      const { root, fixture } = await render(
        withData((d) => {
          d.pocketMoney = pocket;
          d.pocketSpends = [];
        }),
      );
      // jsdom has no scrollBy, so install a stub for this test.
      const scrollBy = vi.fn();
      Element.prototype.scrollBy = scrollBy;
      click(root, 'pocket-person-toggle');
      fixture.detectChanges();
      scrollBy.mockClear();
      click(root, 'pocket-person-toggle');
      fixture.detectChanges();
      await fixture.whenStable();
      expect(scrollBy).not.toHaveBeenCalled();
      delete (Element.prototype as Partial<Element>).scrollBy;
    });

    it('toggles when the amount inside the row is tapped, not only the name', async () => {
      const { root, fixture } = await render(
        withData((d) => {
          d.pocketMoney = pocket;
          d.pocketSpends = [];
        }),
      );
      const toggle = root.querySelector('[data-testid=pocket-person-toggle]')!;
      expect(toggle.contains(root.querySelector('[data-testid=pocket-person-left]'))).toBe(true);
      click(root, 'pocket-person-left');
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
    });

    it('collapses the forecast note but keeps the result and the warning visible', async () => {
      const { root, fixture } = await render(
        withData((d) => {
          setBudget(d, 100);
          d.recurring = [];
        }),
      );
      const toggle = root.querySelector('[data-testid=forecast-toggle]')!;
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(hidden(root, 'forecast-note')).toBe(true);
      expect(hidden(root, 'forecast-value')).toBe(false);
      expect(hidden(root, 'forecast-warning')).toBe(false);
      click(root, 'forecast-toggle');
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(hidden(root, 'forecast-note')).toBe(false);
    });

    it('remembers the expanded state when Home is opened again', async () => {
      const { root, fixture } = await render(
        withData((d) => {
          d.pocketMoney = pocket;
        }),
      );
      click(root, 'pocket-person-toggle');
      fixture.detectChanges();
      fixture.destroy();
      const again = TestBed.createComponent(OverviewView);
      await again.whenStable();
      const root2 = again.nativeElement as HTMLElement;
      expect(
        root2.querySelector('[data-testid=pocket-person-toggle]')!.getAttribute('aria-expanded'),
      ).toBe('true');
    });

    it('uses real buttons, so keyboard and screen readers work', async () => {
      const { root } = await render(
        withData((d) => {
          d.pocketMoney = pocket;
          setBudget(d, 100);
        }),
      );
      for (const id of ['pocket-person-toggle', 'forecast-toggle']) {
        const el = root.querySelector(`[data-testid=${id}]`)!;
        expect(el.tagName).toBe('BUTTON');
        expect(el.getAttribute('type')).toBe('button');
      }
    });
  });

  it('shows the forecast with its explanation and no warning when the budget holds', async () => {
    const { root, text } = await render(
      withData((d) => {
        setBudget(d, 100000000);
        d.recurring = [];
      }),
    );
    expect(text('forecast')).toContain('FORECAST LEFT');
    expect(text('forecast-note')).toMatch(
      /a day so far. The 4 remaining days .+, plus .+ recurring still due/,
    );
    expect(root.querySelector('[data-testid=forecast-warning]')).toBeNull();
  });

  it('adds recurring costs not yet booked to the forecast note', async () => {
    const { text } = await render(
      withData((d) => {
        setBudget(d, 100000000);
        d.recurring = [
          {
            id: 'gym',
            name: 'Gym',
            amountCents: 4200,
            categoryId: d.categories[0].id,
            interval: 'monthly',
            dayOfMonth: 28,
            nextDue: '2026-11-28',
            paused: false,
          },
        ];
      }),
    );
    expect(text('forecast-note')).toContain('42 €');
  });

  it('warns when the forecast is negative', async () => {
    const { text } = await render(
      withData((d) => {
        setBudget(d, 1000);
      }),
    );
    expect(text('forecast')).toContain('FORECAST OVER BUDGET');
    expect(text('forecast-warning')).toMatch(/over budget\.$/);
  });

  it('hides the forecast without a budget', async () => {
    const { root } = await render(
      withData((d) => {
        setBudget(d, 0);
      }),
    );
    expect(root.querySelector('[data-testid=forecast]')).toBeNull();
  });

  it('does not divide by zero without a budget', async () => {
    const { root } = await render(
      withData((d) => {
        setBudget(d, 0);
      }),
    );
    expect(root.querySelector<HTMLElement>('app-progress-bar .fill')?.style.width).toBe('0%');
  });

  it('warns about the category closest to its limit', async () => {
    const { text } = await render(
      withData((d) => {
        d.categories.forEach((x) => (x.monthlyLimitCents = null));
        const c = d.categories[0] as Category;
        const spent = d.transactions
          .filter((t) => t.categoryId === c.id && t.date.startsWith('2026-11'))
          .reduce((s, t) => s + t.amountCents, 0);
        c.monthlyLimitCents = Math.round(spent / 0.95);
      }),
    );
    expect(text('warning')).toMatch(/^.+ is at 95% of its limit$/);
  });

  it('says a category is over its limit above 100 percent', async () => {
    const { text } = await render(
      withData((d) => {
        d.categories.forEach((x) => (x.monthlyLimitCents = null));
        d.categories[0].monthlyLimitCents = 1;
      }),
    );
    expect(text('warning')).toMatch(/is over its limit/);
  });

  it('says a category is over its limit when spending exactly reaches it', async () => {
    const { text, root } = await render(
      withData((d) => {
        d.categories.forEach((x) => (x.monthlyLimitCents = null));
        d.transactions = [
          {
            ...d.transactions[0],
            categoryId: d.categories[0].id,
            amountCents: 10000,
            date: '2026-11-05',
          },
        ];
        d.categories[0].monthlyLimitCents = 10000;
      }),
    );
    expect(text('warning')).toMatch(/is over its limit \(100%\)/);
    expect(root.querySelector('[data-testid=row-percent]')?.classList).toContain('over');
  });

  it('shows no warning when no category has a limit', async () => {
    const { root } = await render(
      withData((d) => {
        d.categories.forEach((c) => (c.monthlyLimitCents = null));
      }),
    );
    expect(root.querySelector('[data-testid=warning]')).toBeNull();
  });

  it('draws one donut segment per category with spend, in the category color', async () => {
    const { root, store } = await render(seedData());
    const segments = root.querySelectorAll('[data-testid=donut-segment]');
    const withSpend = new Set(
      store
        .transactions()
        .filter((t) => t.date.startsWith('2026-11'))
        .map((t) => t.categoryId),
    );
    expect(segments.length).toBe(withSpend.size);
    const colors = store.categories().map((c) => c.color);
    for (const seg of Array.from(segments)) {
      expect(colors).toContain(seg.getAttribute('stroke'));
    }
    const shares = Array.from(segments).map((s) => parseFloat(s.getAttribute('stroke-dasharray')!));
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
  });

  it('shows name and amount of a hovered or clicked segment in the donut center', async () => {
    const { root, store, fixture, text } = await render(seedData());
    expect(root.querySelector('[data-testid=donut-center]')).toBeNull();
    expect(root.querySelector('[data-testid=donut]')!.classList).not.toContain('has-active');
    const segments = Array.from(root.querySelectorAll('[data-testid=donut-segment]'));
    segments[0].dispatchEvent(new Event('mouseenter'));
    fixture.detectChanges();
    const names = store.categories().map((c) => c.name);
    expect(names.some((n) => text('donut-center')!.includes(n))).toBe(true);
    expect(text('donut-center')).toMatch(/€/);
    expect(root.querySelector('[data-testid=donut]')!.classList).toContain('has-active');
    segments[0].dispatchEvent(new Event('mouseleave'));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=donut-center]')).toBeNull();
    segments[1].dispatchEvent(new Event('click'));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=donut-center]')).not.toBeNull();
    segments[1].dispatchEvent(new Event('click'));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=donut-center]')).toBeNull();
  });

  it('clears the donut center when the hovered, selected segment is clicked again', async () => {
    const { root, fixture } = await render(seedData());
    const seg = root.querySelector('[data-testid=donut-segment]')!;
    seg.dispatchEvent(new Event('mouseenter'));
    seg.dispatchEvent(new Event('click'));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=donut-center]')).not.toBeNull();
    seg.dispatchEvent(new Event('click'));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=donut-center]')).toBeNull();
  });

  it('shows the share in the donut center and links the legend row to the segment', async () => {
    const { root, fixture } = await render(seedData());
    const seg = root.querySelector('[data-testid=donut-segment]')!;
    seg.dispatchEvent(new Event('mouseenter'));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=donut-center-share]')!.textContent).toMatch(/^\d+%$/);
    expect(root.querySelectorAll('[data-testid=category-row].active').length).toBe(1);
  });

  it('highlights the donut segment when a legend row is hovered', async () => {
    const { root, fixture } = await render(seedData());
    const row = root.querySelector('[data-testid=category-row]')!;
    row.dispatchEvent(new Event('mouseenter'));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=donut-center]')).not.toBeNull();
  });

  it('gives touch feedback on touch-down and offers a hidden data table', async () => {
    const { root, fixture } = await render(seedData());
    const hit = root.querySelector('.donut-hit')!;
    hit.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=donut-center]')).not.toBeNull();
    const rows = root.querySelectorAll('[data-testid=donut-table] tbody tr');
    expect(rows.length).toBe(root.querySelectorAll('[data-testid=donut-segment]').length);
  });

  it('keeps page swipes out of the donut', async () => {
    const { root } = await render(seedData());
    expect(root.querySelector('.donut-wrap')!.hasAttribute('data-no-swipe')).toBe(true);
  });

  it('lists every category with icon, name, spent and percent of limit', async () => {
    const { root, store } = await render(
      withData((d) => {
        d.categories.forEach((x) => (x.monthlyLimitCents = null));
        d.categories[0].monthlyLimitCents = 1000;
      }),
    );
    const rows = root.querySelectorAll<HTMLElement>('[data-testid=category-row]');
    expect(rows.length).toBe(store.categories().length);
    expect(rows[0].querySelector('app-icon')!.getAttribute('data-icon')).toBe(
      store.categories()[0].icon,
    );
    expect(rows[0].textContent).toContain(store.categories()[0].name);
    expect(rows[0].querySelector('[data-testid=row-percent]')?.textContent).toMatch(
      /\d+% of limit/,
    );
    expect(rows[1].querySelector('[data-testid=row-percent]')?.textContent).toContain('no limit');
  });

  it('shows an empty state and no donut when the month has no transactions', async () => {
    const { root, text } = await render(
      withData((d) => {
        d.transactions = d.transactions.filter((t) => !t.date.startsWith('2026-11'));
      }),
    );
    expect(text('empty')).toContain('write the first line');
    expect(text('empty')).toContain('Add your first expense');
    expect(root.querySelector('[data-testid=donut]')).toBeNull();
    expect(root.querySelectorAll('[data-testid=category-row]').length).toBe(0);
  });

  it('calls a category over its limit at 100.4 percent, which rounds to 100', async () => {
    const { text, root } = await render(
      withData((d) => {
        d.categories.forEach((x) => (x.monthlyLimitCents = null));
        d.transactions = [
          {
            ...d.transactions[0],
            categoryId: d.categories[0].id,
            amountCents: 10040,
            date: '2026-11-05',
          },
        ];
        d.categories[0].monthlyLimitCents = 10000;
      }),
    );
    expect(text('warning')).toBe(`${seedData().categories[0].name} is over its limit (100%)`);
    expect(root.querySelector('[data-testid=row-percent]')?.classList).toContain('over');
  });
});

describe('OverviewView in German', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T12:00:00'));
  });
  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(I18n).setLanguage('en');
  });

  it('shows a German heading', async () => {
    const { root, fixture } = await render(
      withData((d) => {
        d.transactions = [{ ...d.transactions[0], date: '2026-11-02' }];
        d.categories.forEach((c) => (c.monthlyLimitCents = null));
      }),
    );
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(root.querySelector('.label')?.textContent).toBe('Bisher ausgegeben');
  });

  it('shows pocket money spends with a German short date', async () => {
    const { root, fixture } = await render(
      withData((d) => {
        d.pocketMoney = [{ id: 'a', name: 'Ann', amountCents: 2000 }];
        d.pocketSpends = [{ id: 's1', amountCents: 500, date: '2026-11-02', note: 'Sticker' }];
      }),
    );
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=pocket-spend-meta]')?.textContent).toContain('2. Nov.');
  });

  it('shows the empty state in German', async () => {
    const { text, root, fixture } = await render(
      withData((d) => {
        d.transactions = [];
      }),
    );
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(text('empty')).toContain('Schreiben wir die erste Zeile.');
    expect(root.querySelector('[data-testid=empty-cta]')?.textContent).toContain(
      'Erste Ausgabe hinzufügen',
    );
  });

  it('shows the forecast in German', async () => {
    const { text, fixture } = await render(
      withData((d) => {
        setBudget(d, 1000);
      }),
    );
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(text('forecast')).toContain('PROGNOSE ÜBER BUDGET');
    expect(text('forecast-warning')).toMatch(/am Monatsende .+ über dem Budget\.$/);
  });
});

describe('OverviewView derived budget', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('shows the sum of all category limits and follows limit changes', async () => {
    const { store, fixture, text } = await render(seedData());
    expect(text('budget')).toBe('2.090 €');
    store.setCategoryLimit('rent', 80000);
    fixture.detectChanges();
    expect(text('budget')).toBe('2.110 €');
  });

  it('shows a past month with the budget it had when a limit changes later', async () => {
    const { store, fixture, text } = await render(seedData());
    store.setCategoryLimit('rent', 80000);
    store.selectMonth('2026-10');
    fixture.detectChanges();
    expect(text('budget')).toBe('2.090 €');
    store.selectMonth('2026-12');
    fixture.detectChanges();
    expect(text('budget')).toBe('2.110 €');
  });

  it('follows the month selected in the header and drops the forecast outside the current month', async () => {
    const { store, fixture, root } = await render(
      withData((d) => {
        setBudget(d, 100000);
        d.transactions = [
          {
            ...d.transactions[0],
            id: 'sep',
            date: '2026-09-02',
            note: 'September one',
            amountCents: 4000,
          },
          {
            ...d.transactions[0],
            id: 'nov',
            date: '2026-11-05',
            note: 'November one',
            amountCents: 1000,
          },
        ];
      }),
    );
    expect(root.querySelector('[data-testid=spent]')?.textContent).toContain('10');
    expect(root.querySelector('[data-testid=forecast]')).not.toBeNull();

    store.stepMonth(-2);
    fixture.detectChanges();
    expect(root.querySelector('[data-testid=forecast]')).toBeNull();
    expect(root.querySelector('[data-testid=spent]')?.textContent).toContain('40');
  });

  describe('forecast chart', () => {
    const lines = (root: HTMLElement) =>
      [...root.querySelectorAll('[data-testid=forecast-month-chart] .legend-item')].map((l) =>
        l.textContent!.trim(),
      );
    const rows = (root: HTMLElement) =>
      [
        ...root.querySelectorAll(
          '[data-testid=forecast-month-chart] [data-testid=line-chart-table] tbody tr',
        ),
      ].map((r) => [...r.children].map((c) => c.textContent!.replace(/\s+/g, ' ').trim()));

    it('draws the expected and the actual spend for every day of the month', async () => {
      const { root } = await render(withData((d) => setBudget(d, 200000)));
      expect(lines(root)).toEqual(['Expected', 'Actual']);
      expect(rows(root)).toHaveLength(30);
    });

    it('stops the actual curve at today', async () => {
      const { root } = await render(withData((d) => setBudget(d, 200000)));
      const table = rows(root);
      expect(table[25][2]).not.toBe('');
      expect(table[26][2]).toBe('');
      expect(table[29][1]).not.toBe('');
    });

    it('stores the forecast of the current month once', async () => {
      const { store, fixture } = await render(withData((d) => setBudget(d, 200000)));
      const stored = store.forecasts()['2026-11'];
      expect(stored).toHaveLength(30);
      const data = store.data();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(store.data()).toBe(data);
    });

    it('stores a forecast that ends at the budget and does not drop below its start', async () => {
      const { store } = await render(withData((d) => setBudget(d, 200000)));
      const stored = store.forecasts()['2026-11'];
      expect(stored[29]).toBe(200000);
      for (let i = 1; i < stored.length; i++)
        expect(stored[i]).toBeGreaterThanOrEqual(stored[i - 1]);
    });

    it('shows the stored forecast next to the actual spend of a past month', async () => {
      const { store, fixture, root } = await render(
        withData((d) => {
          setBudget(d, 100000);
          d.forecasts = { '2026-09': Array.from({ length: 30 }, (_, i) => (i + 1) * 100) };
          d.transactions = [
            { ...d.transactions[0], id: 'sep', date: '2026-09-02', amountCents: 4000 },
          ];
        }),
      );
      store.stepMonth(-2);
      fixture.detectChanges();
      expect(lines(root)).toEqual(['Expected', 'Actual']);
      expect(rows(root)[29]).toEqual(['30', '30 €', '40 €']);
      expect(root.querySelector('[data-testid=chart-no-forecast]')).toBeNull();
    });

    it('shows only the actual spend of a past month without a stored forecast', async () => {
      const { store, fixture, root } = await render(
        withData((d) => {
          d.transactions = [
            { ...d.transactions[0], id: 'sep', date: '2026-09-02', amountCents: 4000 },
          ];
        }),
      );
      store.stepMonth(-2);
      fixture.detectChanges();
      expect(lines(root)).toEqual(['Actual']);
      expect(root.querySelector('[data-testid=chart-no-forecast]')).not.toBeNull();
    });

    it('ignores a stored forecast that does not have one value per day', async () => {
      const { store, fixture, root } = await render(
        withData((d) => {
          d.forecasts = { '2026-09': [100, 200] };
          d.transactions = [
            { ...d.transactions[0], id: 'sep', date: '2026-09-02', amountCents: 4000 },
          ];
        }),
      );
      store.stepMonth(-2);
      fixture.detectChanges();
      expect(lines(root)).toEqual(['Actual']);
    });

    it('hides the forecast card for a past month without spend or forecast', async () => {
      const { store, fixture, root } = await render(withData(() => {}));
      store.stepMonth(-5);
      fixture.detectChanges();
      expect(root.querySelector('[data-testid=forecast-card]')).toBeNull();
    });
  });

  it('links spent to the expenses of the month and budget to the budget view', async () => {
    const { root } = await render(withData((d) => setBudget(d, 200000)));
    const href = (id: string) =>
      root.querySelector<HTMLAnchorElement>(`[data-testid=${id}]`)?.getAttribute('href');
    expect(href('spent-link')).toBe(
      '/transactions?kind=expense&fixed=exclude&from=2026-11-01&to=2026-11-30',
    );
    expect(href('budget-link')).toBe('/budgets');
  });

  it('links every category row to its expenses of the month', async () => {
    const { root, store } = await render(withData((d) => setBudget(d, 200000)));
    const first = root.querySelector<HTMLAnchorElement>('[data-testid=category-row]')!;
    const id = store.categories()[0].id;
    expect(first.getAttribute('href')).toBe(
      `/transactions?kind=expense&from=2026-11-01&to=2026-11-30&category=${id}`,
    );
  });
});

describe('OverviewView reflection goal', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  const reflection = (id: string, status: 'done' | 'skipped', nextGoal?: string) => ({
    id,
    status,
    nextGoal,
    updatedAt: '2026-12-01',
  });

  it("shows the goal of last month's reflection", async () => {
    const { text } = await render(
      withData((d) => (d.reflections = [reflection('2026-11', 'done', 'Cook more')])),
    );
    expect(text('next-goal')).toBe('Cook more');
  });

  it('hides the goal while another month than the current one is shown', async () => {
    const { store, fixture, text } = await render(
      withData((d) => (d.reflections = [reflection('2026-11', 'done', 'Cook more')])),
    );
    store.selectMonth('2026-10');
    await fixture.whenStable();
    expect(text('next-goal')).toBeUndefined();
  });

  it('shows nothing without a goal, for a skipped month or for an older month', async () => {
    for (const reflections of [
      [],
      [reflection('2026-11', 'skipped')],
      [reflection('2026-11', 'done')],
      [reflection('2026-10', 'done', 'Old goal')],
    ]) {
      TestBed.resetTestingModule();
      const { text } = await render(withData((d) => (d.reflections = reflections)));
      expect(text('next-goal')).toBeUndefined();
    }
  });
});

import { TestBed } from '@angular/core/testing';
import { StoreData } from '../data/model';
import { SEED_ENABLED, seedData } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { RecurringView } from './recurring-view';

async function render(stored: StoreData) {
  const bridge: StorageBridge = {
    seed: false,
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: bridge },
      { provide: SEED_ENABLED, useValue: false },
    ],
  });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(RecurringView);
  await fixture.whenStable();
  return { store, fixture, root: fixture.nativeElement as HTMLElement };
}

function row(root: HTMLElement, name: string): HTMLElement {
  const found = [...root.querySelectorAll<HTMLElement>('[data-testid=recurring-row]')].find((r) =>
    r.querySelector('[data-testid=recurring-name]')!.textContent!.includes(name),
  );
  if (!found) throw new Error(`No row for ${name}`);
  return found;
}

const text = (el: Element, id: string) =>
  el
    .querySelector(`[data-testid=${id}]`)!
    .textContent!.replace(/\u00a0/g, ' ')
    .trim();

describe('RecurringView list', () => {
  it('shows icon, name, schedule text, auto tag and amount per item', async () => {
    const { root } = await render(seedData());
    expect(root.querySelectorAll('[data-testid=recurring-row]').length).toBe(6);
    const rent = row(root, 'Rent');
    expect(text(rent, 'recurring-schedule')).toBe('1st of every month');
    expect(text(rent, 'recurring-tag')).toBe('auto');
    expect(text(rent, 'recurring-amount')).toBe('780 €');
    expect(rent.querySelector('.tile')!.textContent!.trim()).not.toBe('');
    expect(text(row(root, 'Gym'), 'recurring-schedule')).toBe('every 3 months · 9 Dec');
    expect(text(row(root, 'Cloud'), 'recurring-schedule')).toBe('yearly · 3 Mar');
  });

  it('shows the monthly total with longer cycles normalized', async () => {
    const { root } = await render(seedData());
    // 1002.98 + 29.90 / 3 + 99.90 / 12 = 1021.27
    expect(text(root, 'fixed-total')).toContain('1.021,27 €');
    expect(text(root, 'fixed-total')).toContain('FIXED COSTS / MONTH');
  });

  it('shows an empty state', async () => {
    const { root } = await render({ ...seedData(), recurring: [] });
    expect(root.querySelector('[data-testid=recurring-empty]')).toBeTruthy();
  });
});

import { TestBed } from '@angular/core/testing';
import { Store } from '../data/store';
import { MonthPicker } from './month-picker';

describe('MonthPicker', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  async function render() {
    const fixture = TestBed.createComponent(MonthPicker);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const q = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const click = async (id: string) => {
      q(id)!.click();
      await fixture.whenStable();
    };
    return { fixture, root, q, click, store: TestBed.inject(Store) };
  }

  it('is closed at first and shows the selected month on the trigger', async () => {
    const { q } = await render();
    expect(q('month-picker')).toBeNull();
    expect(q('month-label')!.textContent).toBe('November 2026');
  });

  it('opens on the year of the selected month and marks it', async () => {
    const { q, click } = await render();
    await click('month-picker-toggle');
    expect(q('picker-year')!.textContent).toBe('2026');
    expect(q('picker-month-11')!.classList).toContain('selected');
    expect(q('picker-month-3')!.classList).not.toContain('selected');
  });

  it('jumps to a month of another year and closes', async () => {
    const { q, click, store } = await render();
    await click('month-picker-toggle');
    await click('picker-year-prev');
    expect(q('picker-year')!.textContent).toBe('2025');
    expect(q('picker-month-11')!.classList).not.toContain('selected');
    await click('picker-month-3');
    expect(store.selectedMonth()).toBe('2025-03');
    expect(q('month-picker')).toBeNull();
    expect(q('month-label')!.textContent).toBe('March 2025');
  });

  it('returns to the year of the selected month when reopened without a pick', async () => {
    const { q, click } = await render();
    await click('month-picker-toggle');
    await click('picker-year-next');
    await click('month-picker-toggle');
    await click('month-picker-toggle');
    expect(q('picker-year')!.textContent).toBe('2026');
  });

  it('closes on Escape and on a click outside', async () => {
    const { fixture, q, click } = await render();
    await click('month-picker-toggle');
    (fixture.nativeElement as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await fixture.whenStable();
    expect(q('month-picker')).toBeNull();

    await click('month-picker-toggle');
    document.body.click();
    await fixture.whenStable();
    expect(q('month-picker')).toBeNull();
  });
});

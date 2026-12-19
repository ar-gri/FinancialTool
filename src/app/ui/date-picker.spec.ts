import { TestBed } from '@angular/core/testing';
import { DatePicker } from './date-picker';

describe('DatePicker', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T12:00:00'));
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  async function render(value = '', clearable = false) {
    const fixture = TestBed.createComponent(DatePicker);
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('clearable', clearable);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const q = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const click = async (id: string) => {
      q(id)!.click();
      await fixture.whenStable();
    };
    return { fixture, root, q, click };
  }

  it('shows the chosen day on the trigger, or a prompt when empty', async () => {
    expect((await render('2026-11-05')).q('date-text')!.textContent).toBe('Nov 5, 2026');
    expect((await render('')).q('date-text')!.textContent).toBe('Pick a date');
  });

  it('opens on the month of the value and marks the day', async () => {
    const { fixture, root, q } = await render('2026-03-09');
    expect(q('date-popover')).toBeNull();
    root.querySelector<HTMLElement>('.trigger')!.click();
    await fixture.whenStable();
    expect(q('date-month')!.textContent).toBe('March 2026');
    expect(q('date-day-9')!.classList).toContain('selected');
    expect(q('date-day-31')).not.toBeNull();
    expect(q('date-day-32')).toBeNull();
  });

  it('picks a day, updates the value and closes', async () => {
    const { fixture, root, q, click } = await render('2026-11-05');
    root.querySelector<HTMLElement>('.trigger')!.click();
    await fixture.whenStable();
    await click('date-next');
    await click('date-day-14');
    expect(fixture.componentInstance.value()).toBe('2026-12-14');
    expect(q('date-popover')).toBeNull();
  });

  it('steps across a year boundary', async () => {
    const { fixture, root, q, click } = await render('2026-01-10');
    root.querySelector<HTMLElement>('.trigger')!.click();
    await fixture.whenStable();
    await click('date-prev');
    expect(q('date-month')!.textContent).toBe('December 2025');
  });

  it('jumps to today and clears only when clearable', async () => {
    const plain = await render('2026-01-10');
    plain.root.querySelector<HTMLElement>('.trigger')!.click();
    await plain.fixture.whenStable();
    expect(plain.q('date-clear')).toBeNull();
    await plain.click('date-today');
    expect(plain.fixture.componentInstance.value()).toBe('2026-11-26');

    const clearable = await render('2026-01-10', true);
    clearable.root.querySelector<HTMLElement>('.trigger')!.click();
    await clearable.fixture.whenStable();
    await clearable.click('date-clear');
    expect(clearable.fixture.componentInstance.value()).toBe('');
  });

  it('focuses the selected day on open and returns focus to the trigger on close', async () => {
    const { fixture, root, q } = await render('2026-11-05');
    const trigger = root.querySelector<HTMLElement>('.trigger')!;
    document.body.append(root);
    trigger.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(q('date-day-5'));
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on Escape', async () => {
    const { fixture, root, q } = await render('2026-01-10');
    root.querySelector<HTMLElement>('.trigger')!.click();
    await fixture.whenStable();
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(q('date-popover')).toBeNull();
  });

  it('stops Escape while open so a modal around it stays, but not while closed', async () => {
    const { fixture, root } = await render('2026-01-10');
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    const escape = () =>
      root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    escape();
    expect(outer).toHaveBeenCalledTimes(1);
    root.querySelector<HTMLElement>('.trigger')!.click();
    await fixture.whenStable();
    escape();
    expect(outer).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', outer);
  });
});

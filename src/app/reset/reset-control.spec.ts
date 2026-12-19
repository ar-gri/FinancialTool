import { TestBed } from '@angular/core/testing';
import { AppReset } from '../data/app-reset';
import { ResetControl } from './reset-control';

function setup(run: () => Promise<void>) {
  TestBed.configureTestingModule({ providers: [{ provide: AppReset, useValue: { run } }] });
  const fixture = TestBed.createComponent(ResetControl);
  const el = fixture.nativeElement as HTMLElement;
  const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const click = async (id: string) => {
    q(id)!.click();
    await fixture.whenStable();
  };
  return { fixture, q, click };
}

describe('ResetControl', () => {
  it('asks first and deletes nothing until the user confirms', async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const { fixture, q, click } = setup(run);
    await fixture.whenStable();
    expect(q('reset-dialog')).toBeNull();
    await click('reset-open');
    expect(q('reset-dialog')).not.toBeNull();
    expect(run).not.toHaveBeenCalled();
    await click('reset-confirm');
    expect(run).not.toHaveBeenCalled();
    await click('reset-delete-budgets');
    expect(run).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledWith({ keepBudgets: false });
  });

  it('keeps the budgets when the user says so', async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const { fixture, click } = setup(run);
    await fixture.whenStable();
    await click('reset-open');
    await click('reset-confirm');
    await click('reset-keep-budgets');
    expect(run).toHaveBeenCalledWith({ keepBudgets: true });
  });

  it('cancels from the budget question without resetting', async () => {
    const run = vi.fn();
    const { fixture, q, click } = setup(run);
    await fixture.whenStable();
    await click('reset-open');
    await click('reset-confirm');
    await click('reset-cancel');
    expect(q('reset-dialog')).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it('closes on cancel without resetting', async () => {
    const run = vi.fn();
    const { fixture, q, click } = setup(run);
    await fixture.whenStable();
    await click('reset-open');
    await click('reset-cancel');
    expect(q('reset-dialog')).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it('moves from the first question to the budgets question in a different dialog', async () => {
    const { fixture, q, click } = setup(vi.fn().mockResolvedValue(undefined));
    await fixture.whenStable();
    await click('reset-open');
    expect(q('reset-dialog')!.textContent).toContain('Delete');
    expect(q('reset-keep-budgets')).toBeNull();
    await click('reset-confirm');
    expect(q('reset-confirm')).toBeNull();
    expect(q('reset-keep-budgets')).not.toBeNull();
    expect(q('reset-dialog')).not.toBeNull();
  });

  it('closes on Escape, but not while the deletion runs', async () => {
    let finish!: () => void;
    const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { fixture, q, click } = setup(run);
    await fixture.whenStable();
    await click('reset-open');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(q('reset-dialog')).toBeNull();

    await click('reset-open');
    await click('reset-confirm');
    await click('reset-delete-budgets');
    expect(q('reset-working')).not.toBeNull();
    expect(q('reset-delete-budgets')).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(q('reset-dialog')).not.toBeNull();
    finish();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(q('reset-done')).not.toBeNull();
    expect(q('reset-working')).toBeNull();
    await click('reset-ok');
    expect(q('reset-dialog')).toBeNull();
  });

  it('shows an error and allows another try when the reset fails', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('disk')).mockResolvedValue(undefined);
    const { fixture, q, click } = setup(run);
    await fixture.whenStable();
    await click('reset-open');
    await click('reset-confirm');
    await click('reset-keep-budgets');
    expect(q('reset-error')).not.toBeNull();
    expect(q('reset-keep-budgets')).not.toBeNull();
    await click('reset-keep-budgets');
    expect(run).toHaveBeenCalledTimes(2);
    expect(q('reset-error')).toBeNull();
  });
});

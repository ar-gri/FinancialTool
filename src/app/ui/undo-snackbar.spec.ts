import { TestBed } from '@angular/core/testing';
import { UndoSnackbar } from './undo-snackbar';
import { Undo } from './undo';

describe('UndoSnackbar', () => {
  it('shows the message and runs the undo from its button', async () => {
    const fixture = TestBed.createComponent(UndoSnackbar);
    const root = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(root.querySelector('[data-testid=undo-snackbar]')).toBeNull();
    const undo = vi.fn();
    TestBed.inject(Undo).show('1 transaction deleted.', undo);
    await fixture.whenStable();
    expect(root.querySelector('[data-testid=undo-message]')!.textContent).toBe(
      '1 transaction deleted.',
    );
    root.querySelector<HTMLElement>('[data-testid=undo-action]')!.click();
    await fixture.whenStable();
    expect(undo).toHaveBeenCalledTimes(1);
    expect(root.querySelector('[data-testid=undo-snackbar]')).toBeNull();
  });
});

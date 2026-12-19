import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ConfirmDialog } from './confirm-dialog';

@Component({
  imports: [ConfirmDialog],
  template: `
    <app-confirm-dialog
      title="Delete it?"
      [message]="message()"
      confirmLabel="Yes"
      cancelLabel="No"
      [danger]="danger()"
      testid="dlg"
      backdropTestid="backdrop"
      confirmTestid="yes"
      cancelTestid="no"
      (confirmed)="confirmed = confirmed + 1"
      (cancelled)="cancelled = cancelled + 1"
    />
  `,
})
class Host {
  readonly message = signal<string | null>('This cannot be undone.');
  readonly danger = signal(false);
  confirmed = 0;
  cancelled = 0;
}

async function setup() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const q = (id: string) => root.querySelector<HTMLElement>(`[data-testid=${id}]`);
  return { fixture, q, host: fixture.componentInstance };
}

describe('ConfirmDialog', () => {
  it('shows title, message and both labels in an alert dialog', async () => {
    const { q } = await setup();
    const dialog = q('dlg')!;
    expect(dialog.getAttribute('role')).toBe('alertdialog');
    expect(dialog.textContent).toContain('Delete it?');
    expect(dialog.textContent).toContain('This cannot be undone.');
    expect(q('yes')!.textContent).toContain('Yes');
    expect(q('no')!.textContent).toContain('No');
  });

  it('points the dialog at its title and message', async () => {
    const { q } = await setup();
    const dialog = q('dlg')!;
    const title = dialog.querySelector(`#${dialog.getAttribute('aria-labelledby')}`);
    const message = dialog.querySelector(`#${dialog.getAttribute('aria-describedby')}`);
    expect(title!.textContent).toContain('Delete it?');
    expect(message!.textContent).toContain('This cannot be undone.');
  });

  it('omits the message and its description when none is given', async () => {
    const { fixture, q, host } = await setup();
    host.message.set(null);
    await fixture.whenStable();
    expect(q('dlg')!.hasAttribute('aria-describedby')).toBe(false);
  });

  it('emits confirmed from the confirm button and cancelled from the cancel button', async () => {
    const { q, host } = await setup();
    q('yes')!.click();
    expect(host.confirmed).toBe(1);
    q('no')!.click();
    expect(host.cancelled).toBe(1);
  });

  it('emits cancelled when the backdrop is tapped', async () => {
    const { q, host } = await setup();
    q('backdrop')!.click();
    expect(host.cancelled).toBe(1);
  });

  it('emits cancelled on Escape', async () => {
    const { fixture, host } = await setup();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(host.cancelled).toBe(1);
  });

  it('styles the confirm button as danger only when asked', async () => {
    const { fixture, q, host } = await setup();
    expect(q('yes')!.classList).toContain('app-button--primary');
    host.danger.set(true);
    await fixture.whenStable();
    expect(q('yes')!.classList).toContain('app-button--danger');
  });
});

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Dialog } from './dialog';

@Component({
  imports: [Dialog],
  template: `
    <button type="button" data-testid="trigger">open</button>
    @if (open()) {
      <app-dialog
        label="Outer"
        testid="outer"
        backdropTestid="outer-backdrop"
        [modal]="modal()"
        [dismissOnBackdrop]="dismissOnBackdrop()"
        [dismissOnEscape]="dismissOnEscape()"
        [swipeToClose]="true"
        (closed)="closes = closes + 1"
      >
        <button type="button" data-testid="first">first</button>
        <button type="button" data-testid="last">last</button>
      </app-dialog>
    }
    @if (nonModal()) {
      <app-dialog [modal]="false" testid="loose">loose</app-dialog>
    }
    @if (nested()) {
      <app-dialog label="Inner" testid="inner" (closed)="nested.set(false)">
        <button type="button" data-testid="inner-button">inner</button>
      </app-dialog>
    }
  `,
})
class Host {
  readonly open = signal(true);
  readonly nested = signal(false);
  readonly nonModal = signal(false);
  readonly modal = signal(true);
  readonly dismissOnBackdrop = signal(true);
  readonly dismissOnEscape = signal(true);
  closes = 0;
}

async function setup() {
  // The trigger takes focus first, as a real button would before it opens a dialog.
  const fixture = TestBed.createComponent(Host);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  root.querySelector<HTMLElement>('[data-testid=trigger]')!.focus();
  await fixture.whenStable();
  const q = (id: string) => root.querySelector<HTMLElement>(`[data-testid=${id}]`);
  return { fixture, root, q, host: fixture.componentInstance };
}

function touch(target: HTMLElement, type: string, clientY: number): void {
  const event = new Event(type, { bubbles: true });
  Object.assign(event, { touches: type === 'touchend' ? [] : [{ clientY }] });
  target.dispatchEvent(event);
}

describe('Dialog', () => {
  it('labels the panel with its role and aria attributes', async () => {
    const { q } = await setup();
    const panel = q('outer')!;
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(panel.getAttribute('aria-label')).toBe('Outer');
  });

  it('keeps swipes on a modal backdrop away from the page behind', async () => {
    const { q } = await setup();
    expect(q('outer-backdrop')!.hasAttribute('data-no-swipe')).toBe(true);
  });

  it('moves focus to the first control on open and back to the trigger on close', async () => {
    const { fixture, q, host } = await setup();
    expect(document.activeElement).toBe(q('first'));
    host.open.set(false);
    await fixture.whenStable();
    expect(document.activeElement).toBe(q('trigger'));
  });

  it('keeps Tab inside the panel', async () => {
    const { q } = await setup();
    q('last')!.focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    q('last')!.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(q('first'));

    const back = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    q('first')!.dispatchEvent(back);
    expect(document.activeElement).toBe(q('last'));
  });

  it('asks to close on Escape, also when focus is outside the panel', async () => {
    const { q, host } = await setup();
    q('first')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(host.closes).toBe(1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.closes).toBe(2);
  });

  it('closes only the topmost dialog on Escape', async () => {
    const { fixture, q, host } = await setup();
    host.nested.set(true);
    await fixture.whenStable();
    q('inner-button')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await fixture.whenStable();
    expect(q('inner')).toBeNull();
    expect(host.closes).toBe(0);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.closes).toBe(1);
  });

  it('ignores Escape when dismissOnEscape is off', async () => {
    const { fixture, q, host } = await setup();
    host.dismissOnEscape.set(false);
    await fixture.whenStable();
    q('first')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.closes).toBe(0);
  });

  it('closes on a backdrop click but not on a click inside the panel', async () => {
    const { q, host } = await setup();
    q('first')!.click();
    q('outer')!.click();
    expect(host.closes).toBe(0);
    q('outer-backdrop')!.click();
    expect(host.closes).toBe(1);
  });

  it('keeps a backdrop click from closing when dismissOnBackdrop is off', async () => {
    const { fixture, q, host } = await setup();
    host.dismissOnBackdrop.set(false);
    await fixture.whenStable();
    q('outer-backdrop')!.click();
    expect(host.closes).toBe(0);
  });

  it('ignores a swipe that starts inside a scrolled child of the panel', async () => {
    const { q, host } = await setup();
    const child = q('first')!;
    Object.defineProperty(child, 'scrollTop', { value: 20 });
    touch(child, 'touchstart', 100);
    touch(child, 'touchmove', 260);
    touch(child, 'touchend', 260);
    expect(host.closes).toBe(0);
  });

  it('closes on Escape although a non-modal dialog opened later', async () => {
    const { fixture, q, host } = await setup();
    host.nonModal.set(true);
    await fixture.whenStable();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.closes).toBe(1);
    expect(q('loose')).not.toBeNull();
  });

  it('closes after the panel is dragged far enough down, and snaps back otherwise', async () => {
    const { q, host } = await setup();
    const panel = q('outer')!;
    touch(panel, 'touchstart', 100);
    touch(panel, 'touchmove', 130);
    touch(panel, 'touchend', 130);
    expect(host.closes).toBe(0);
    touch(panel, 'touchstart', 100);
    touch(panel, 'touchmove', 220);
    touch(panel, 'touchend', 220);
    expect(host.closes).toBe(1);
  });

  it('does not trap focus, close on Escape or autofocus when it is not modal', async () => {
    const { fixture, q, host } = await setup();
    host.modal.set(false);
    host.open.set(false);
    await fixture.whenStable();
    host.open.set(true);
    await fixture.whenStable();
    expect(q('outer')!.getAttribute('aria-modal')).toBe('false');
    expect(document.activeElement).toBe(q('trigger'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.closes).toBe(0);
  });
});

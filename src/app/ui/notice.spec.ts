import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Notice, NoticeVariant } from './notice';

@Component({
  imports: [Notice],
  template: `
    <app-notice
      [variant]="variant"
      [dismissible]="dismissible"
      [busy]="busy"
      [announce]="announce"
      dismissLabel="Close"
      testid="notice"
      dismissTestid="notice-close"
      (dismissed)="dismissCount = dismissCount + 1"
      (scrimClick)="scrimCount = scrimCount + 1"
    >
      <span data-testid="message">Hello</span>
      <button noticeActions data-testid="action">Go</button>
    </app-notice>
  `,
})
class Host {
  variant: NoticeVariant = 'info';
  dismissible = false;
  busy = false;
  announce: 'auto' | 'none' = 'auto';
  dismissCount = 0;
  scrimCount = 0;
}

describe('Notice', () => {
  async function render(setup: (host: Host) => void = () => {}) {
    const fixture = TestBed.createComponent(Host);
    setup(fixture.componentInstance);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const get = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    return { fixture, el, get, host: fixture.componentInstance };
  }

  it('is a status for info and warning and an alert for error', async () => {
    expect((await render()).get('notice')!.getAttribute('role')).toBe('status');
    expect((await render((h) => (h.variant = 'warning'))).get('notice')!.getAttribute('role')).toBe(
      'status',
    );
    const error = await render((h) => (h.variant = 'error'));
    expect(error.get('notice')!.getAttribute('role')).toBe('alert');
    expect(error.get('notice')!.dataset['variant']).toBe('error');
  });

  it('has no role when announce is none', async () => {
    const { get } = await render((h) => ((h.variant = 'error'), (h.announce = 'none')));
    expect(get('notice')!.hasAttribute('role')).toBe(false);
  });

  it('projects the message and the actions', async () => {
    const { get } = await render();
    expect(get('notice')!.contains(get('message'))).toBe(true);
    expect(get('notice')!.contains(get('action'))).toBe(true);
  });

  it('shows no close button unless dismissible', async () => {
    expect((await render()).get('notice-close')).toBeNull();
  });

  it('emits dismissed from the labelled close button', async () => {
    const { get, host, fixture } = await render((h) => (h.dismissible = true));
    const close = get('notice-close') as HTMLButtonElement;
    expect(close.getAttribute('aria-label')).toBe('Close');
    close.click();
    await fixture.whenStable();
    expect(host.dismissCount).toBe(1);
  });

  it('shows a spinner hidden from screen readers only while busy', async () => {
    expect((await render()).el.querySelector('.spinner')).toBeNull();
    const busy = await render((h) => (h.busy = true));
    expect(busy.el.querySelector('.spinner')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('reports a click on the notice host but not inside the notice', async () => {
    const { el, get, host, fixture } = await render();
    get('notice')!.click();
    expect(host.scrimCount).toBe(0);
    el.querySelector<HTMLElement>('app-notice')!.click();
    await fixture.whenStable();
    expect(host.scrimCount).toBe(1);
  });
});

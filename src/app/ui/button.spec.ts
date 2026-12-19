import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Button } from './button';

@Component({
  imports: [Button],
  template: `
    <button appButton data-testid="plain" (click)="clicks = clicks + 1">Plain</button>
    <button appButton variant="primary" type="submit" data-testid="submit">Save</button>
    <button appButton variant="ghost" class="extra" [class.active]="active" data-testid="ghost">
      X
    </button>
    <button appButton variant="danger" [disabled]="true" data-testid="off">Del</button>
  `,
})
class Host {
  clicks = 0;
  active = true;
}

describe('Button', () => {
  async function render(): Promise<{ el: HTMLElement; host: Host }> {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return { el: fixture.nativeElement as HTMLElement, host: fixture.componentInstance };
  }
  const get = (el: HTMLElement, id: string) =>
    el.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;

  it('stays a real button element and defaults to type button', async () => {
    const { el } = await render();
    expect(get(el, 'plain').tagName).toBe('BUTTON');
    expect(get(el, 'plain').type).toBe('button');
  });

  it('keeps an explicit submit type', async () => {
    const { el } = await render();
    expect(get(el, 'submit').type).toBe('submit');
  });

  it('adds the variant class and keeps the caller classes', async () => {
    const { el } = await render();
    const ghost = get(el, 'ghost');
    expect(ghost.classList.contains('app-button--ghost')).toBe(true);
    expect(ghost.classList.contains('extra')).toBe(true);
    expect(ghost.classList.contains('active')).toBe(true);
  });

  it('has no variant class without a variant', async () => {
    const { el } = await render();
    expect(get(el, 'plain').className).not.toContain('--');
  });

  it('passes clicks and disabled through', async () => {
    const { el, host } = await render();
    get(el, 'plain').click();
    expect(host.clicks).toBe(1);
    expect(get(el, 'off').disabled).toBe(true);
  });
});

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Toggle } from './toggle';

@Component({
  imports: [Toggle],
  template: `
    <app-toggle testId="sw" [checked]="on()" (changed)="on.set($event)">Notifications</app-toggle>
  `,
})
class Host {
  readonly on = signal(false);
}

describe('Toggle', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      '[data-testid=sw]',
    )!;
    return { fixture, input };
  }

  it('renders a checkbox input with the switch role and projected label', async () => {
    const { input } = await render();
    expect(input.type).toBe('checkbox');
    expect(input.getAttribute('role')).toBe('switch');
    expect(input.closest('label')!.textContent).toContain('Notifications');
  });

  it('emits the new state when clicked', async () => {
    const { fixture, input } = await render();
    input.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.on()).toBe(true);
    expect(input.checked).toBe(true);
  });
});

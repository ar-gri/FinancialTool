import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Checkbox } from './checkbox';

@Component({
  imports: [Checkbox],
  template: `
    <app-checkbox testId="box" name="agree" [checked]="on()" (changed)="on.set($event)">
      Agree
    </app-checkbox>
    <app-checkbox testId="off" [disabled]="true" ariaLabel="Locked" />
  `,
})
class Host {
  readonly on = signal(false);
}

describe('Checkbox', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const input = (id: string) => el.querySelector<HTMLInputElement>(`[data-testid=${id}]`)!;
    return { fixture, el, input };
  }

  it('renders a native checkbox inside a label with the projected text', async () => {
    const { el, input } = await render();
    expect(input('box').type).toBe('checkbox');
    expect(input('box').name).toBe('agree');
    expect(input('box').closest('label')!.textContent).toContain('Agree');
    expect(el.querySelector('input[role=switch]')).toBeNull();
  });

  it('emits the new checked state when clicked', async () => {
    const { fixture, input } = await render();
    input('box').click();
    await fixture.whenStable();
    expect(fixture.componentInstance.on()).toBe(true);
    expect(input('box').checked).toBe(true);
  });

  it('passes disabled and the aria label to the input', async () => {
    const { input } = await render();
    expect(input('off').disabled).toBe(true);
    expect(input('off').getAttribute('aria-label')).toBe('Locked');
  });
});

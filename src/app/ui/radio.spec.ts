import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Radio } from './radio';

@Component({
  imports: [Radio],
  template: `
    <app-radio testId="a" name="mode" [checked]="mode() === 'a'" (changed)="mode.set('a')"
      >A</app-radio
    >
    <app-radio testId="b" name="mode" [checked]="mode() === 'b'" (changed)="mode.set('b')"
      >B</app-radio
    >
  `,
})
class Host {
  readonly mode = signal('a');
}

describe('Radio', () => {
  it('renders native radios and emits when one is selected', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const a = el.querySelector<HTMLInputElement>('[data-testid=a]')!;
    const b = el.querySelector<HTMLInputElement>('[data-testid=b]')!;
    expect(b.type).toBe('radio');
    expect(a.checked).toBe(true);
    b.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.mode()).toBe('b');
    expect(b.closest('label')!.textContent).toContain('B');
  });
});

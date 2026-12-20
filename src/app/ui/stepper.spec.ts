import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Stepper } from './stepper';

@Component({
  imports: [Stepper],
  template: `
    <app-stepper
      prevLabel="Back"
      nextLabel="Forward"
      prevTestId="p"
      nextTestId="n"
      [prevDisabled]="atStart()"
      [nextText]="nextText()"
      (prev)="log.push('prev')"
      (next)="log.push('next')"
      ><span class="mid">2026</span></app-stepper
    >
  `,
})
class Host {
  atStart = signal(false);
  nextText = signal<string | null>(null);
  log: string[] = [];
}

describe('Stepper', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const btn = (id: string) => root.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;
    return { fixture, root, btn };
  }

  it('emits prev and next and shows the projected content between the buttons', () => {
    const { fixture, root, btn } = setup();
    btn('p').click();
    btn('n').click();
    expect(fixture.componentInstance.log).toEqual(['prev', 'next']);
    expect(root.querySelector('.mid')?.textContent).toBe('2026');
    expect(btn('p').getAttribute('aria-label')).toBe('Back');
  });

  it('disables a bound', () => {
    const { fixture, btn } = setup();
    fixture.componentInstance.atStart.set(true);
    fixture.detectChanges();
    expect(btn('p').disabled).toBe(true);
    expect(btn('n').disabled).toBe(false);
  });

  it('shows text on the pill look', () => {
    const { fixture, btn } = setup();
    fixture.componentInstance.nextText.set('Next');
    fixture.detectChanges();
    expect(btn('n').textContent).toContain('Next');
    expect(btn('n').classList).toContain('pill');
  });
});

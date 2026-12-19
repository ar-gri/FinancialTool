import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ProgressBar } from './progress-bar';

@Component({
  imports: [ProgressBar],
  template: `
    <app-progress-bar id="named" label="Saved" [value]="30" [max]="60" fillTestId="fill" />
    <app-progress-bar id="decor" [value]="150" />
    <app-progress-bar id="unknown" label="Used" [value]="null" tone="over" />
  `,
})
class Host {}

describe('ProgressBar', () => {
  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('exposes progressbar semantics and fills value / max', async () => {
    const el = await render();
    const bar = el.querySelector('#named')!;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.getAttribute('aria-label')).toBe('Saved');
    expect(bar.getAttribute('aria-valuenow')).toBe('30');
    expect(bar.getAttribute('aria-valuemax')).toBe('60');
    expect(el.querySelector<HTMLElement>('[data-testid=fill]')!.style.width).toBe('50%');
  });

  it('hides a bar without label and caps the fill at 100%', async () => {
    const bar = (await render()).querySelector('#decor')!;
    expect(bar.getAttribute('role')).toBeNull();
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(bar.querySelector<HTMLElement>('.fill')!.style.width).toBe('100%');
  });

  it('has no aria-valuenow when the value is unknown', async () => {
    const bar = (await render()).querySelector('#unknown')!;
    expect(bar.hasAttribute('aria-valuenow')).toBe(false);
    expect(bar.getAttribute('data-tone')).toBe('over');
  });
});

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EmptyState } from './empty-state';

@Component({
  imports: [EmptyState],
  template: `
    <app-empty-state message="Nothing here" actionLabel="Do it" (action)="clicks = clicks + 1" />
    <app-empty-state id="linked" mood="worried" message="Go" actionLabel="Open" link="/budgets" />
  `,
})
class Host {
  clicks = 0;
}

describe('EmptyState', () => {
  it('shows the message and emits action when the button is clicked', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const first = el.querySelector('app-empty-state')!;
    expect(first.textContent).toContain('Nothing here');
    first.querySelector('button')!.click();
    expect(fixture.componentInstance.clicks).toBe(1);
  });

  it('renders a link instead of a button when given a route', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const linked = (fixture.nativeElement as HTMLElement).querySelector('#linked')!;
    expect(linked.querySelector('button')).toBeNull();
    expect(linked.querySelector('a')!.getAttribute('href')).toBe('/budgets');
  });

  it('shows Mochi in the requested mood, happy by default', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-empty-state app-mochi')!.getAttribute('data-mood')).toBe('happy');
    expect(el.querySelector('#linked app-mochi')!.getAttribute('data-mood')).toBe('worried');
  });
});

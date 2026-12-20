import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PageHeader, PageHeaderLevel } from './page-header';

@Component({
  imports: [PageHeader],
  template: `
    <app-page-header [heading]="heading" [subtitle]="subtitle" [level]="level" headingTestId="h">
      <span headerLeading data-testid="leading">‹</span>
      <span data-testid="middle">middle</span>
      <button headerActions data-testid="action">go</button>
    </app-page-header>
  `,
})
class Host {
  heading = 'Pocket';
  subtitle = '';
  level: PageHeaderLevel = 2;
}

describe('PageHeader', () => {
  function render(setup: (host: Host) => void = () => {}) {
    const fixture = TestBed.createComponent(Host);
    setup(fixture.componentInstance);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders the heading as an h2 by default, inside a header element', () => {
    const el = render();
    const heading = el.querySelector('header h2[data-testid="h"]')!;
    expect(heading.textContent?.trim()).toBe('Pocket');
  });

  it('uses the requested heading level', () => {
    expect(render((h) => (h.level = 1)).querySelector('h1[data-testid="h"]')).not.toBeNull();
    expect(render((h) => (h.level = 3)).querySelector('h3[data-testid="h"]')).not.toBeNull();
  });

  it('shows the subtitle only when given', () => {
    expect(render().querySelector('.subtitle')).toBeNull();
    const el = render((h) => (h.subtitle = 'This month'));
    expect(el.querySelector('.subtitle')!.textContent?.trim()).toBe('This month');
  });

  it('renders no heading when none is given', () => {
    expect(render((h) => (h.heading = '')).querySelector('.heading')).toBeNull();
  });

  it('keeps the slot order: leading, heading, content, actions', () => {
    const header = render().querySelector('header')!;
    const order = Array.from(header.querySelectorAll('[data-testid]')).map((n) =>
      n.getAttribute('data-testid'),
    );
    expect(order).toEqual(['leading', 'h', 'middle', 'action']);
  });
});

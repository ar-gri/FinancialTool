import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Card } from './card';

@Component({
  imports: [Card],
  template: `
    <app-card id="plain"><p>Body</p></app-card>
    <app-card id="compact" padding="compact"
      ><h2 cardHeader>Title</h2>
      <p>Body</p></app-card
    >
  `,
})
class Host {}

describe('Card', () => {
  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('uses default padding unless told otherwise', async () => {
    const el = await render();
    expect(el.querySelector('#plain')!.getAttribute('data-padding')).toBe('default');
    expect(el.querySelector('#compact')!.getAttribute('data-padding')).toBe('compact');
  });

  it('projects the header before the body', async () => {
    const el = await render();
    const children = Array.from(el.querySelector('#compact')!.children).map((c) => c.tagName);
    expect(children).toEqual(['H2', 'P']);
  });

  it('shows its content', async () => {
    const el = await render();
    expect(el.querySelector('#plain')!.textContent).toContain('Body');
  });
});

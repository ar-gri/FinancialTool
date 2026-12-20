import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Tabs } from './tabs';

@Component({
  imports: [Tabs],
  template: `<app-tabs
    [tabs]="tabs"
    [(selected)]="selected"
    idPrefix="t"
    panelId="panel"
    ariaLabel="Demo"
  />`,
})
class Host {
  tabs = [
    { id: 'a', label: 'A', testId: 'tab-a' },
    { id: 'b', label: 'B', testId: 'tab-b' },
    { id: 'c', label: 'C', testId: 'tab-c' },
  ];
  selected = signal('a');
}

describe('Tabs', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const el = (id: string) =>
      fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement;
    const press = (from: string, key: string) => {
      el(from).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      fixture.detectChanges();
    };
    return { fixture, el, press };
  }

  it('sets tab roles, selection and roving tabindex', () => {
    const { fixture, el } = setup();
    expect(fixture.nativeElement.querySelector('[role="tablist"]').getAttribute('aria-label')).toBe(
      'Demo',
    );
    expect(el('tab-a').getAttribute('role')).toBe('tab');
    expect(el('tab-a').getAttribute('aria-selected')).toBe('true');
    expect(el('tab-a').getAttribute('aria-controls')).toBe('panel');
    expect(el('tab-a').tabIndex).toBe(0);
    expect(el('tab-b').tabIndex).toBe(-1);
  });

  it('selects on click', () => {
    const { fixture, el } = setup();
    el('tab-b').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selected()).toBe('b');
  });

  it('moves with arrow keys (wrapping), Home and End, and focuses the new tab', () => {
    const { fixture, el, press } = setup();
    press('tab-a', 'ArrowLeft');
    expect(fixture.componentInstance.selected()).toBe('c');
    press('tab-c', 'ArrowRight');
    expect(fixture.componentInstance.selected()).toBe('a');
    press('tab-a', 'End');
    expect(fixture.componentInstance.selected()).toBe('c');
    expect(document.activeElement).toBe(el('tab-c'));
    press('tab-c', 'Home');
    expect(fixture.componentInstance.selected()).toBe('a');
  });
});

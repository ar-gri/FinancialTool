import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { List } from './list';
import { ListRow } from './list-row';

@Component({
  imports: [List, ListRow],
  template: `
    <ul appList data-testid="plain" aria-label="Plain list">
      <li appListRow data-testid="row">One</li>
    </ul>
    <ul appList variant="boxed" data-testid="boxed">
      <li appListRow variant="divided">Two</li>
    </ul>
  `,
})
class Host {}

describe('List', () => {
  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('stays a real ul and keeps attributes set by the view', async () => {
    const list = (await render()).querySelector('[data-testid="plain"]')!;
    expect(list.tagName).toBe('UL');
    expect(list.getAttribute('aria-label')).toBe('Plain list');
  });

  it('is plain unless told otherwise', async () => {
    const el = await render();
    expect(el.querySelector('[data-testid="plain"]')!.getAttribute('data-variant')).toBe('plain');
    expect(el.querySelector('[data-testid="boxed"]')!.getAttribute('data-variant')).toBe('boxed');
  });

  it('keeps rows as li children of the list', async () => {
    const row = (await render()).querySelector('[data-testid="row"]')!;
    expect(row.tagName).toBe('LI');
    expect(row.parentElement!.tagName).toBe('UL');
  });
});

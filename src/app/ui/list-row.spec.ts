import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { List } from './list';
import { ListRow } from './list-row';

@Component({
  imports: [List, ListRow],
  template: `
    <ul appList>
      <li appListRow id="plain"><b>Loose</b></li>
      <li appListRow id="card" variant="card">
        <button rowActions>Edit</button>
        <span rowTrailing>5 EUR</span>
        <span rowContent>Name</span>
        <span rowLeading>Tile</span>
      </li>
    </ul>
  `,
})
class Host {}

describe('ListRow', () => {
  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('is a plain li unless told otherwise', async () => {
    const el = await render();
    expect(el.querySelector('#plain')!.tagName).toBe('LI');
    expect(el.querySelector('#plain')!.getAttribute('data-variant')).toBe('plain');
    expect(el.querySelector('#card')!.getAttribute('data-variant')).toBe('card');
  });

  it('orders the slots leading, content, trailing, actions whatever the markup order', async () => {
    const el = await render();
    const order = Array.from(el.querySelector('#card')!.children).map((c) => c.textContent);
    expect(order).toEqual(['Tile', 'Name', '5 EUR', 'Edit']);
  });

  it('shows content without a slot', async () => {
    expect((await render()).querySelector('#plain')!.textContent).toContain('Loose');
  });
});

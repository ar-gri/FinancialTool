import { ChangeDetectionStrategy, Component, ViewEncapsulation, input } from '@angular/core';

export type ListRowVariant = 'plain' | 'card' | 'divided';

/**
 * One row of an `appList` (`<li appListRow>`). Mark children with `rowLeading` (tile, icon),
 * `rowContent` (the text, takes the free space), `rowTrailing` (amount, tag) or `rowActions` (buttons)
 * and the row lines them up. Children stay direct children of the `<li>`, so a view that needs a grid
 * can still set `display: grid` on its own row class.
 * `plain` has no surface, `card` is a bordered card per row, `divided` separates rows with a divider.
 */
@Component({
  selector: 'li[appListRow]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // None: the host is the <li> in the parent's template, so the parent's classes must merge with ours.
  encapsulation: ViewEncapsulation.None,
  templateUrl: './list-row.html',
  styleUrl: './list-row.css',
  host: { '[attr.data-variant]': 'variant()' },
})
export class ListRow {
  readonly variant = input<ListRowVariant>('plain');
}

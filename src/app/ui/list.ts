import { ChangeDetectionStrategy, Component, ViewEncapsulation, input } from '@angular/core';

export type ListVariant = 'plain' | 'boxed' | 'bulleted';

/**
 * The app's one list. It is an attribute component (`<ul appList>`), so the element stays a real
 * `<ul>`: list semantics, `aria-label` and `data-testid` work as before.
 * `plain` is a gapped column of rows; `boxed` puts the whole list on one bordered surface (use it with
 * `divided` rows); `bulleted` is a classic bullet list for short text lines. The gap comes from `--list-gap`, which a view may set on the list.
 */
@Component({
  selector: 'ul[appList]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // None: the host is the <ul> in the parent's template, so the parent's classes must merge with ours.
  encapsulation: ViewEncapsulation.None,
  templateUrl: './list.html',
  styleUrl: './list.css',
  host: { '[attr.data-variant]': 'variant()' },
})
export class List {
  readonly variant = input<ListVariant>('plain');
}

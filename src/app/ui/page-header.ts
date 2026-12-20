import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type PageHeaderLevel = 1 | 2 | 3;

/**
 * The header of a page, card or section: an optional heading with subtitle, free content next to
 * it, and actions. Slots, in order: `[headerLeading]`, heading + subtitle, default content,
 * `[headerActions]`.
 *
 * The component only owns the `<header>` element and the heading. The layout (flex, grid, gaps,
 * height) belongs to the view: give the host a class and set `display` there, because the inner
 * `<header>` is `display: contents`. The heading look is set with `--page-header-*` properties.
 *
 * The input is called `heading` and not `title`, so a `title` attribute can never end up as a
 * browser tooltip on the host.
 */
@Component({
  selector: 'app-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './page-header.html',
  styleUrl: './page-header.css',
})
export class PageHeader {
  readonly heading = input('');
  readonly subtitle = input('');
  /** Which `<h1>`..`<h3>` to render, so the page outline stays correct. */
  readonly level = input<PageHeaderLevel>(2);
  /** Lets a view's specs find the heading element. */
  readonly headingTestId = input<string | null>(null);
}

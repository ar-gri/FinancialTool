import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Params, RouterLink } from '@angular/router';

/**
 * A small figure with a label on top: `<app-stat label="SPENT"><span appAnimatedMoney …></span></app-stat>`.
 * The projected content is the value. Pass `link` to make the whole stat a router link; put an
 * element with the `statTrend` attribute in it to show a trend line under the value.
 * Views size the value with `--stat-value-size`.
 */
@Component({
  selector: 'app-stat',
  imports: [NgTemplateOutlet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stat.html',
  styleUrl: './stat.css',
})
export class Stat {
  readonly label = input.required<string>();
  /** Router path; when set the stat is a link. */
  readonly link = input<string | null>(null);
  readonly queryParams = input<Params | null>(null);
  /** Marks the value in the "over budget" colour. */
  readonly negative = input(false, { transform: booleanAttribute });
  /** Lets a view's specs find the link element. */
  readonly linkTestId = input<string | null>(null);
}

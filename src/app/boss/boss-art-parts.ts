import { ChangeDetectionStrategy, Component, ViewEncapsulation, input } from '@angular/core';
import { Season } from '../game/seasons';

/** The face parts of Mochi in SVG: eyes with glint, round cheeks, a small cute-but-grumpy mouth. */
@Component({
  selector: 'g[app-boss-face]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <svg:g class="face">
      <svg:ellipse
        class="cheek"
        [attr.cx]="cx() - spread() - 9"
        [attr.cy]="cy() + 9"
        rx="6"
        ry="4"
      />
      <svg:ellipse
        class="cheek"
        [attr.cx]="cx() + spread() + 9"
        [attr.cy]="cy() + 9"
        rx="6"
        ry="4"
      />
      <svg:ellipse class="f-ink" [attr.cx]="cx() - spread()" [attr.cy]="cy()" rx="4" ry="5" />
      <svg:ellipse class="f-ink" [attr.cx]="cx() + spread()" [attr.cy]="cy()" rx="4" ry="5" />
      <svg:circle
        class="f-surface"
        [attr.cx]="cx() - spread() + 1.3"
        [attr.cy]="cy() - 1.8"
        r="1.6"
      />
      <svg:circle
        class="f-surface"
        [attr.cx]="cx() + spread() + 1.3"
        [attr.cy]="cy() - 1.8"
        r="1.6"
      />
      @if (grumpy()) {
        <svg:path
          class="line"
          [attr.d]="
            'M' +
            (cx() - spread() - 6) +
            ' ' +
            (cy() - 9) +
            'L' +
            (cx() - spread() + 4) +
            ' ' +
            (cy() - 6.5) +
            'M' +
            (cx() + spread() + 6) +
            ' ' +
            (cy() - 9) +
            'L' +
            (cx() + spread() - 4) +
            ' ' +
            (cy() - 6.5)
          "
        />
      }
      @switch (mouth()) {
        @case ('frown') {
          <svg:path
            class="line"
            [attr.d]="
              'M' +
              (cx() - 6) +
              ' ' +
              (cy() + 13) +
              'Q' +
              cx() +
              ' ' +
              (cy() + 8) +
              ' ' +
              (cx() + 6) +
              ' ' +
              (cy() + 13)
            "
          />
        }
        @case ('smile') {
          <svg:path
            class="line"
            [attr.d]="
              'M' +
              (cx() - 6) +
              ' ' +
              (cy() + 9) +
              'Q' +
              cx() +
              ' ' +
              (cy() + 15) +
              ' ' +
              (cx() + 6) +
              ' ' +
              (cy() + 9)
            "
          />
        }
      }
    </svg:g>
  `,
})
export class BossFace {
  readonly cx = input(60);
  readonly cy = input(62);
  /** Half the distance between the eyes. */
  readonly spread = input(13);
  readonly mouth = input<'frown' | 'smile' | 'none'>('frown');
  readonly grumpy = input(true);
}

/** Small decor in the corners that follows the season; drawn in the accent colour of the season. */
@Component({
  selector: 'g[app-season-decor]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <svg:g class="decor">
      @switch (season()) {
        @case ('spring') {
          <svg:ellipse
            class="f-season o2"
            cx="13"
            cy="15"
            rx="6"
            ry="3.4"
            transform="rotate(-35 13 15)"
          />
          <svg:ellipse
            class="f-season o2"
            cx="107"
            cy="12"
            rx="5"
            ry="3"
            transform="rotate(30 107 12)"
          />
          <svg:ellipse
            class="f-season o2"
            cx="109"
            cy="96"
            rx="6"
            ry="3.4"
            transform="rotate(-20 109 96)"
          />
          <svg:ellipse
            class="f-season o2"
            cx="11"
            cy="104"
            rx="4.5"
            ry="2.7"
            transform="rotate(40 11 104)"
          />
        }
        @case ('summer') {
          <svg:circle class="f-season" cx="13" cy="26" r="6" opacity="0.35" />
          <svg:circle class="f-season o2" cx="13" cy="26" r="2.6" />
          <svg:circle class="f-season" cx="108" cy="86" r="6" opacity="0.35" />
          <svg:circle class="f-season o2" cx="108" cy="86" r="2.6" />
          <svg:circle class="f-season o2" cx="104" cy="30" r="2" />
          <svg:path class="line-thin" d="M107 4V10" />
          <svg:rect class="f-season o2" x="101" y="10" width="12" height="14" rx="5" />
        }
        @case ('autumn') {
          <svg:path
            class="f-season o2"
            d="M0-8L2.2-3.6L7-5L4.6-0.6L8 2.4L3 3L3 8L0 5.6L-3 8L-3 3L-8 2.4L-4.6-0.6L-7-5L-2.2-3.6Z"
            transform="translate(14 15) rotate(-20)"
          />
          <svg:path
            class="f-season o2"
            d="M0-8L2.2-3.6L7-5L4.6-0.6L8 2.4L3 3L3 8L0 5.6L-3 8L-3 3L-8 2.4L-4.6-0.6L-7-5L-2.2-3.6Z"
            transform="translate(108 100) rotate(25) scale(0.9)"
          />
          <svg:path
            class="f-season o2"
            d="M0-8L2.2-3.6L7-5L4.6-0.6L8 2.4L3 3L3 8L0 5.6L-3 8L-3 3L-8 2.4L-4.6-0.6L-7-5L-2.2-3.6Z"
            transform="translate(108 14) rotate(10) scale(0.65)"
          />
        }
        @case ('winter') {
          <svg:circle class="f-surface o2" cx="13" cy="14" r="3.4" />
          <svg:circle class="f-surface o2" cx="106" cy="20" r="2.6" />
          <svg:circle class="f-surface o2" cx="109" cy="98" r="3.4" />
          <svg:circle class="f-surface o2" cx="12" cy="100" r="2.4" />
          <svg:path class="s-season" d="M24 8V18M19 13H29" />
          <svg:path class="s-season" d="M100 100V108M96 104H104" />
        }
      }
    </svg:g>
  `,
})
export class SeasonDecor {
  readonly season = input.required<Season>();
}

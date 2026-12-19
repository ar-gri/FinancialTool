import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type CardPadding = 'compact' | 'default' | 'roomy';

/**
 * The bordered surface every view groups its content on. Put an element with the `cardHeader`
 * attribute first to give the card a header; everything else is the body.
 * Views tweak layout (alignment, margins, grid) from their own CSS on the host element.
 */
@Component({
  selector: 'app-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './card.html',
  styleUrl: './card.css',
  host: { '[attr.data-padding]': 'padding()' },
})
export class Card {
  readonly padding = input<CardPadding>('default');
}

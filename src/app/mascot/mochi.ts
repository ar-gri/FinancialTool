import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type MochiMood = 'happy' | 'neutral' | 'worried';
export type MochiArms = 'down' | 'up';

/** The Mochi mascot, drawn with CSS. All lengths are in `em`, so `size` scales the whole drawing. */
@Component({
  selector: 'app-mochi',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './mochi.css',
  templateUrl: './mochi.html',
  host: {
    role: 'img',
    '[attr.aria-label]': '"Mochi"',
    '[style.font-size.px]': 'size() / 100',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[attr.data-mood]': 'mood()',
    '[attr.data-arms]': 'arms()',
  },
})
export class Mochi {
  /** Edge length in pixels. */
  readonly size = input(100);
  readonly mood = input<MochiMood>('happy');
  readonly arms = input<MochiArms>('down');

  /** Item ids; `null` or an unknown id draws nothing. */
  readonly head = input<string | null>(null);
  readonly face = input<string | null>(null);
  readonly neck = input<string | null>(null);
  readonly body = input<string | null>(null);

  protected readonly armsUp = computed(() => this.arms() === 'up');
}

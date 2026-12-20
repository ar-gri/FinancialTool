import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type TagTone = 'neutral' | 'success' | 'warning' | 'danger';

/**
 * A small pill that labels the state of something ("paused", "overdue", "unlocked").
 * The tone sets the colour; the text is projected. Views place it from their own CSS on the host.
 */
@Component({
  selector: 'app-tag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tag.html',
  styleUrl: './tag.css',
  host: { '[attr.data-tone]': 'tone()' },
})
export class Tag {
  readonly tone = input<TagTone>('neutral');
}

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Button } from './button';

export type NoticeVariant = 'info' | 'warning' | 'error';
/**
 * Where and how the notice sits: `toast` floats at the top of the screen, `inline` is a bar in the
 * page flow, `sheet` is an inline bar on the desktop and a bottom sheet on the phone, `plain` has no
 * box of its own (for use inside a dialog that already has one).
 */
export type NoticeLayout = 'toast' | 'inline' | 'sheet' | 'plain';

/**
 * The app's one banner: a message, optional extra content, action buttons and an optional close button.
 * The default slot takes the message (and anything that belongs to it, like a text field); buttons go
 * into the `[noticeActions]` slot. It does not wrap `app-dialog`; an owner that needs a modal puts
 * the notice inside one.
 *
 * Offsets of the toast are set from outside with CSS variables on `app-notice`: `--notice-top` and `--notice-z`.
 */
@Component({
  selector: 'app-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button],
  templateUrl: './notice.html',
  styleUrl: './notice.css',
  host: {
    '[attr.data-layout]': 'layout()',
    '(click)': 'onHostClick($event)',
  },
})
export class Notice {
  readonly variant = input<NoticeVariant>('info');
  readonly layout = input<NoticeLayout>('inline');
  readonly dismissible = input(false);
  /** Accessible name of the close button, which only shows a ×. */
  readonly dismissLabel = input('');
  /** Shows a spinner in front of the message while something runs. */
  readonly busy = input(false);
  /**
   * `none` drops the live-region role. Use it when the notice holds fields and buttons, or sits
   * inside a dialog that is already announced, so nothing is read out twice.
   */
  readonly announce = input<'auto' | 'none'>('auto');
  readonly testid = input<string | null>(null);
  readonly dismissTestid = input<string | null>(null);
  /** The user pressed the close button. */
  readonly dismissed = output<void>();
  /** The phone's bottom sheet sits on a scrim; a tap on that scrim, outside the sheet, lands here. */
  readonly scrimClick = output<void>();

  /** Errors interrupt a screen reader, everything else waits for a pause. */
  protected readonly role = computed(() => {
    if (this.announce() === 'none') return null;
    return this.variant() === 'error' ? 'alert' : 'status';
  });

  protected onHostClick(event: Event): void {
    if (event.target === event.currentTarget) this.scrimClick.emit();
  }
}

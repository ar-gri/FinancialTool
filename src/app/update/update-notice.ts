import { Component, afterNextRender, computed, inject } from '@angular/core';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { Dialog } from '../ui/dialog';
import { Updater } from './updater';
import { Notice } from '../ui/notice';

/**
 * Tells the user about a newer release: a dialog for the update itself, a small notice while checking. The check starts after the first render, so the normal
 * screen is already up and the update never delays it.
 */
@Component({
  imports: [Dialog, Notice, TPipe],
  selector: 'app-update-notice',
  styleUrl: './update-notice.css',
  templateUrl: './update-notice.html',
})
export class UpdateNotice {
  private readonly updater = inject(Updater);
  private readonly i18n = inject(I18n);
  protected readonly status = this.updater.status;
  protected readonly text = computed(() => {
    const status = this.status();
    return status
      ? this.i18n.t(`update.${status.phase}`, {
          version: status.version,
          status: String(status.status ?? ''),
        })
      : '';
  });
  /** An update is known: it gets a centered dialog. Checking and a failed check stay a small notice. */
  protected readonly isDialog = computed(
    () => !['checking', 'checkFailed'].includes(this.status()?.phase ?? 'checking'),
  );
  /** While the release is checked or the APK downloads there is nothing to dismiss; afterwards the user may close the notice. */
  protected readonly dismissible = computed(
    () => !['checking', 'updating'].includes(this.status()?.phase ?? ''),
  );

  constructor() {
    afterNextRender(() => void this.updater.run());
  }

  protected dismiss(): void {
    this.updater.dismiss();
  }
}

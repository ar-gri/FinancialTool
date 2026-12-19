import { Component, inject, signal } from '@angular/core';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { Dialog } from '../ui/dialog';
import { Icon } from '../ui/icon';
import { AppLock } from './app-lock';
import { LOCK_TIMEOUTS_MS, LockTimeoutMs, MIN_PASSWORD_LENGTH } from './lock-vault';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Radio } from '../ui/radio';
import { Checkbox } from '../ui/checkbox';

/** Sidebar button and dialog for the lock interval, biometrics and the password. Phone only. */
@Component({
  selector: 'app-lock-settings',
  imports: [Checkbox, Radio, Field, Button, Dialog, Icon, TPipe],
  styleUrl: './lock-settings.css',
  templateUrl: './lock-settings.html',
})
export class LockSettings {
  protected readonly lock = inject(AppLock);
  private readonly i18n = inject(I18n);

  protected readonly timeouts = LOCK_TIMEOUTS_MS;
  protected readonly open = signal(false);
  protected readonly message = signal<{ text: string; ok: boolean } | null>(null);
  protected readonly busy = signal(false);

  protected show(): void {
    this.message.set(null);
    this.open.set(true);
  }

  protected close(): void {
    this.open.set(false);
  }

  protected async setTimeout(timeoutMs: LockTimeoutMs): Promise<void> {
    await this.save({ ...this.lock.options(), timeoutMs });
  }

  protected async setBiometric(on: boolean): Promise<void> {
    // Switching on needs one passed prompt, so the user knows it works before relying on it.
    if (on && !(await this.lock.confirmBiometric(this.i18n.t('lock.biometricReason')))) {
      this.message.set({ text: this.i18n.t('lock.biometricFailed'), ok: false });
      return;
    }
    await this.save({ ...this.lock.options(), biometric: on });
  }

  protected async changePassword(event: Event, current: Field, next: Field): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    const newPassword = next.nativeElement.value;
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      this.message.set({
        text: this.i18n.t('lock.tooShort', { min: MIN_PASSWORD_LENGTH }),
        ok: false,
      });
      return;
    }
    this.busy.set(true);
    try {
      const changed = await this.lock.changePassword(current.nativeElement.value, newPassword);
      if (changed) {
        current.reset();
        next.reset();
      }
      this.message.set({
        text: this.i18n.t(changed ? 'lock.passwordChanged' : 'lock.wrongCurrent'),
        ok: changed,
      });
    } catch {
      this.message.set({ text: this.i18n.t('lock.saveFailed'), ok: false });
    } finally {
      this.busy.set(false);
    }
  }

  private async save(options: { biometric: boolean; timeoutMs: LockTimeoutMs }): Promise<void> {
    try {
      await this.lock.updateOptions(options);
      this.message.set(null);
    } catch {
      this.message.set({ text: this.i18n.t('lock.saveFailed'), ok: false });
    }
  }
}

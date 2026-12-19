import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { Field } from '../ui/field';
import { AppLock } from './app-lock';
import { LOCK_TIMEOUTS_MS, LockTimeoutMs, MIN_PASSWORD_LENGTH } from './lock-vault';
import { Button } from '../ui/button';
import { Radio } from '../ui/radio';

type SetupStep = 'password' | 'biometric' | 'timeout';

/**
 * Full-screen cover while the app is closed: first-run setup (password, optional biometrics,
 * lock interval), the unlock form, and the error screen. It also forwards background and
 * foreground changes of the WebView to `AppLock`.
 */
@Component({
  selector: 'app-lock-screen',
  imports: [Radio, Field, Button, TPipe],
  host: { '(document:visibilitychange)': 'visibilityChanged()' },
  styleUrl: './lock-screen.css',
  templateUrl: './lock-screen.html',
})
export class LockScreen {
  protected readonly lock = inject(AppLock);
  private readonly i18n = inject(I18n);

  protected readonly timeouts = LOCK_TIMEOUTS_MS;
  protected readonly step = signal<SetupStep>('password');
  protected readonly message = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly timeout = signal<LockTimeoutMs>(0);

  private password = '';
  private biometric = false;

  protected readonly showBiometricButton = computed(
    () => this.lock.options().biometric && this.lock.biometricAvailable(),
  );

  constructor() {
    // Prompt as soon as the screen locks; the password form stays for when the prompt is dismissed.
    effect(() => {
      if (this.lock.state() === 'locked' && this.showBiometricButton()) {
        untracked(() => void this.promptBiometric());
      }
    });
  }

  protected visibilityChanged(): void {
    if (document.visibilityState === 'hidden') {
      this.lock.leftForeground();
    } else if (
      this.lock.returnedToForeground() &&
      this.lock.state() === 'locked' &&
      this.showBiometricButton()
    ) {
      void this.promptBiometric();
    }
  }

  protected async promptBiometric(): Promise<void> {
    // A prompt started while hidden would fail; the return to the foreground starts it instead.
    if (document.visibilityState !== 'visible') return;
    await this.lock.unlockWithBiometric(this.i18n.t('lock.biometricReason'));
  }

  protected async unlock(event: Event, input: Field): Promise<void> {
    event.preventDefault();
    const password = input.nativeElement.value;
    if (this.busy() || !password) return;
    this.busy.set(true);
    try {
      const result = await this.lock.unlockWithPassword(password);
      input.reset();
      if (result === 'wrong') this.message.set(this.i18n.t('lock.wrong'));
      else if (result === 'wait') {
        const seconds = Math.ceil((this.lock.lockoutUntil() - Date.now()) / 1000);
        this.message.set(this.i18n.t('lock.wait', { seconds: Math.max(seconds, 1) }));
      } else this.message.set(null);
    } finally {
      this.busy.set(false);
    }
  }

  protected choosePassword(event: Event, first: Field, second: Field): void {
    event.preventDefault();
    const password = first.nativeElement.value;
    if (password.length < MIN_PASSWORD_LENGTH) {
      this.message.set(this.i18n.t('lock.tooShort', { min: MIN_PASSWORD_LENGTH }));
    } else if (password !== second.nativeElement.value) {
      this.message.set(this.i18n.t('lock.mismatch'));
    } else {
      this.password = password;
      first.reset();
      second.reset();
      this.message.set(null);
      this.step.set(this.lock.biometricAvailable() ? 'biometric' : 'timeout');
    }
  }

  protected async acceptBiometric(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      if (await this.lock.confirmBiometric(this.i18n.t('lock.biometricReason'))) {
        this.biometric = true;
        this.message.set(null);
        this.step.set('timeout');
      } else {
        this.message.set(this.i18n.t('lock.biometricFailed'));
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected skipBiometric(): void {
    this.biometric = false;
    this.message.set(null);
    this.step.set('timeout');
  }

  protected async finish(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await this.lock.setup(this.password, {
        biometric: this.biometric,
        timeoutMs: this.timeout(),
      });
      this.password = '';
    } catch {
      this.message.set(this.i18n.t('lock.saveFailed'));
    } finally {
      this.busy.set(false);
    }
  }
}

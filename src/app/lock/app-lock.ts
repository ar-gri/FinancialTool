import { computed, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { detectPlatform } from '../data/platform';
import { createKeystoreSecrets, nativeSecureStorage } from '../platform/keystore-secrets';
import { Biometrics, nativeBiometrics } from '../platform/native-biometric';
import { createLockVault, LockOptions, LockVault, MIN_PASSWORD_LENGTH } from './lock-vault';

/**
 * `off`: no lock (desktop, browser). `loading`: the saved lock is being read. `setup`: no
 * password yet. `error`: a saved lock exists but is unreadable, so the app stays closed.
 */
export type LockState = 'off' | 'loading' | 'setup' | 'locked' | 'unlocked' | 'error';

export interface AppLockDeps {
  /** Null where the app has no lock. */
  vault: LockVault | null;
  biometrics: Biometrics | null;
  now(): number;
}

export const APP_LOCK_DEPS = new InjectionToken<AppLockDeps>('APP_LOCK_DEPS', {
  providedIn: 'root',
  factory: () => createAppLockDeps(window),
});

/** The lock exists on Capacitor only, and only when the Keystore plugin is there to hold it. */
export function createAppLockDeps(win: Window): AppLockDeps {
  const plugin = detectPlatform(win) === 'capacitor' ? nativeSecureStorage(win) : null;
  return {
    vault: plugin ? createLockVault(plugin) : null,
    biometrics: nativeBiometrics(win),
    now: () => Date.now(),
  };
}

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_MS = 30_000;

export type UnlockResult = 'ok' | 'wrong' | 'wait';

@Injectable({ providedIn: 'root' })
export class AppLock {
  private readonly deps = inject(APP_LOCK_DEPS);

  readonly state = signal<LockState>(this.deps.vault ? 'loading' : 'off');
  readonly options = signal<LockOptions>({ biometric: false, timeoutMs: 0 });
  /** True when the phone has biometrics the user can switch on. */
  readonly biometricAvailable = signal(false);
  /** Time (ms, `now()` scale) until which password attempts are refused; 0 when not waiting. */
  readonly lockoutUntil = signal(0);
  /** The lock screen covers the app and the app behind it must not react. */
  readonly blocked = computed(() => {
    const state = this.state();
    return state !== 'off' && state !== 'unlocked';
  });

  private failedAttempts = 0;
  private hiddenAt: number | null = null;
  /** The system prompt pauses the WebView; the events it causes must not relock the app. */
  private verifying = false;

  /** Reads the saved lock. Never rejects: a failure leaves the app closed in `error`. */
  async init(): Promise<void> {
    const { vault, biometrics } = this.deps;
    if (!vault) return;
    try {
      const saved = await vault.load();
      this.biometricAvailable.set((await biometrics?.isAvailable()) ?? false);
      if (saved) {
        this.options.set(saved);
        this.state.set('locked');
      } else {
        this.state.set('setup');
      }
    } catch {
      this.state.set('error');
    }
  }

  /** Sets the first password. False when it is too short. */
  async setup(password: string, options: LockOptions): Promise<boolean> {
    if (this.state() !== 'setup' || password.length < MIN_PASSWORD_LENGTH) return false;
    await this.deps.vault!.create(password, options);
    this.options.set(options);
    this.state.set('unlocked');
    return true;
  }

  async unlockWithPassword(password: string): Promise<UnlockResult> {
    if (this.state() !== 'locked') return 'wrong';
    if (this.deps.now() < this.lockoutUntil()) return 'wait';
    if (await this.deps.vault!.verify(password)) {
      this.failedAttempts = 0;
      this.state.set('unlocked');
      return 'ok';
    }
    if (++this.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      this.failedAttempts = 0;
      this.lockoutUntil.set(this.deps.now() + LOCKOUT_MS);
    }
    return 'wrong';
  }

  /** Shows the system prompt; true when the user passed it. Does not change the lock state. */
  async confirmBiometric(reason: string): Promise<boolean> {
    if (!this.deps.biometrics || this.verifying) return false;
    this.verifying = true;
    try {
      return await this.deps.biometrics.verify(reason);
    } finally {
      this.verifying = false;
    }
  }

  async unlockWithBiometric(reason: string): Promise<boolean> {
    if (this.state() !== 'locked' || !this.options().biometric) return false;
    if (!(await this.confirmBiometric(reason))) return false;
    this.failedAttempts = 0;
    this.state.set('unlocked');
    return true;
  }

  async updateOptions(options: LockOptions): Promise<void> {
    await this.deps.vault!.saveOptions(options);
    this.options.set(options);
  }

  /** False when the current password is wrong or the new one is too short. */
  async changePassword(current: string, next: string): Promise<boolean> {
    if (next.length < MIN_PASSWORD_LENGTH) return false;
    return this.deps.vault!.changePassword(current, next);
  }

  /** The WebView went to the background. */
  leftForeground(): void {
    if (this.state() !== 'unlocked' || this.verifying) return;
    this.hiddenAt = this.deps.now();
    // Locked now, so the app switcher preview and the first frame on return show the lock.
    if (this.options().timeoutMs === 0) this.state.set('locked');
  }

  /** The WebView is visible again. True when it was really in the background before. */
  returnedToForeground(): boolean {
    const left = this.hiddenAt;
    this.hiddenAt = null;
    if (left === null) return false;
    if (this.state() === 'unlocked') {
      const away = this.deps.now() - left;
      // A negative time means the clock was set back; lock rather than trust it.
      if (away < 0 || away >= this.options().timeoutMs) this.state.set('locked');
    }
    return true;
  }
}

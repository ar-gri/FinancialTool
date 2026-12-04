import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { AppUpdate, createAppUpdateFor } from '../platform/app-update';

export const APP_UPDATE = new InjectionToken<AppUpdate | null>('APP_UPDATE', {
  providedIn: 'root',
  factory: () => createAppUpdateFor(window),
});

/**
 * `checking`: asking GitHub for the latest release. `updating`: downloading the APK. `installing`: the system installer is open and waits for the
 * user. `permission`: Android first needs the "install unknown apps" switch for this app.
 */
export type UpdatePhase =
  'checking' | 'updating' | 'installing' | 'permission' | 'failed' | 'checkFailed';

export interface UpdateStatus {
  phase: UpdatePhase;
  version: string;
  /** The HTTP status GitHub answered with, for `checkFailed`. */
  status?: number;
}

/** Checks GitHub for a newer release once per launch and hands it to the system installer. */
@Injectable({ providedIn: 'root' })
export class Updater {
  private readonly appUpdate = inject(APP_UPDATE);
  private started = false;

  /** `null` while there is nothing to tell the user. */
  readonly status = signal<UpdateStatus | null>(null);

  /** The APK downloads: nothing else in the app may be used until it is done. */
  readonly blocking = computed(() => this.status()?.phase === 'updating');

  async run(): Promise<void> {
    if (!this.appUpdate || this.started) return;
    this.started = true;
    this.status.set({ phase: 'checking', version: '' });
    let update;
    try {
      update = await this.appUpdate.check();
    } catch (error) {
      const status = (error as { status?: number } | null)?.status;
      this.status.set({ phase: 'checkFailed', version: '', status });
      return;
    }
    if (!update) {
      this.status.set(null);
      return;
    }
    const { version } = update;
    this.status.set({ phase: 'updating', version });
    try {
      await this.appUpdate.install(update);
      this.status.set({ phase: 'installing', version });
    } catch (error) {
      const permission = (error as { code?: string } | null)?.code === 'PERMISSION';
      this.status.set({ phase: permission ? 'permission' : 'failed', version });
    }
  }

  dismiss(): void {
    this.status.set(null);
  }
}

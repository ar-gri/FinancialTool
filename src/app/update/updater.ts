import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { AppUpdate, createAppUpdateFor } from '../platform/app-update';

export const APP_UPDATE = new InjectionToken<AppUpdate | null>('APP_UPDATE', {
  providedIn: 'root',
  factory: () => createAppUpdateFor(window),
});

/**
 * `updating`: downloading the APK. `installing`: the system installer is open and waits for the
 * user. `permission`: Android first needs the "install unknown apps" switch for this app.
 */
export type UpdatePhase = 'updating' | 'installing' | 'permission' | 'failed';

export interface UpdateStatus {
  phase: UpdatePhase;
  version: string;
}

/** Checks GitHub for a newer release once per launch and hands it to the system installer. */
@Injectable({ providedIn: 'root' })
export class Updater {
  private readonly appUpdate = inject(APP_UPDATE);
  private started = false;

  /** `null` while there is nothing to tell the user. */
  readonly status = signal<UpdateStatus | null>(null);

  async run(): Promise<void> {
    if (!this.appUpdate || this.started) return;
    this.started = true;
    const update = await this.appUpdate.check();
    if (!update) return;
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

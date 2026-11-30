import { Component, inject, OnInit, signal } from '@angular/core';
import {
  COMDIRECT,
  ComdirectCredentials,
  ComdirectResult,
  ComdirectStatus,
} from './comdirect-bridge';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';

const EMPTY_FORM: ComdirectCredentials = {
  clientId: '',
  clientSecret: '',
  username: '',
  password: '',
};

@Component({
  selector: 'app-comdirect-view',
  imports: [TPipe],
  styleUrl: './comdirect-view.css',
  templateUrl: './comdirect-view.html',
})
export class ComdirectView implements OnInit {
  private readonly bridge = inject(COMDIRECT);
  private readonly i18n = inject(I18n);

  protected readonly supported = this.bridge !== null;
  protected readonly status = signal<ComdirectStatus | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly form = signal<ComdirectCredentials>({ ...EMPTY_FORM });
  protected readonly tan = signal('');

  async ngOnInit(): Promise<void> {
    if (this.bridge) await this.run(() => this.bridge!.status());
  }

  protected patch(change: Partial<ComdirectCredentials>): void {
    this.form.update((f) => ({ ...f, ...change }));
  }

  protected saveCredentials(): Promise<void> {
    const credentials = this.form();
    return this.run(async () => {
      const result = await this.bridge!.saveCredentials(credentials);
      // The main process keeps the secrets; do not leave them in the component.
      if (result.ok) this.form.set({ ...EMPTY_FORM });
      return result;
    });
  }

  protected startLogin(): Promise<void> {
    this.tan.set('');
    return this.run(() => this.bridge!.startLogin());
  }

  protected confirmTan(): Promise<void> {
    const tan = this.tan();
    return this.run(async () => {
      const result = await this.bridge!.confirmTan(tan);
      this.tan.set('');
      return result;
    });
  }

  protected cancelLogin(): Promise<void> {
    this.tan.set('');
    return this.run(() => this.bridge!.cancelLogin());
  }

  protected remove(): Promise<void> {
    return this.run(() => this.bridge!.clear());
  }

  /**
   * A failed TAN or login drops the pending login in the main process, so the status is fetched
   * again and the user starts over by hand; nothing here retries.
   */
  private async run(action: () => Promise<ComdirectResult>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const result = await action();
      if (result.ok) {
        this.status.set(result.status);
      } else {
        this.error.set(result.message);
        const refreshed = await this.bridge!.status();
        if (refreshed.ok) this.status.set(refreshed.status);
      }
    } catch {
      this.error.set(this.i18n.t('comdirect.noAnswer'));
    } finally {
      this.busy.set(false);
    }
  }
}

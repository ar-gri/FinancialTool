import { Component, computed, inject, OnInit, signal } from '@angular/core';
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
  private readonly failure = signal<{ code: string; message: string } | null>(null);
  /** Translated by code so it follows language switches; unknown codes show the main-process text. */
  protected readonly error = computed(() => {
    const failure = this.failure();
    if (!failure) return null;
    const key =
      failure.code === 'NO_ANSWER' ? 'comdirect.noAnswer' : `comdirect.error.${failure.code}`;
    const text = this.i18n.t(key);
    return text === key ? failure.message : text;
  });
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
    this.failure.set(null);
    try {
      const result = await action();
      if (result.ok) {
        this.status.set(result.status);
      } else {
        this.failure.set({ code: result.code, message: result.message });
        const refreshed = await this.bridge!.status();
        if (refreshed.ok) this.status.set(refreshed.status);
      }
    } catch {
      this.failure.set({ code: 'NO_ANSWER', message: '' });
    } finally {
      this.busy.set(false);
    }
  }
}

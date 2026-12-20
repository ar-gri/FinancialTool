import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, OnInit, signal, untracked } from '@angular/core';
import {
  COMDIRECT,
  ComdirectCredentials,
  ComdirectLogin,
  ComdirectResult,
  ComdirectStatus,
} from './comdirect-bridge';
import {
  BankConflict,
  BankConflictChoice,
  COMDIRECT_ALL_WINDOW,
  COMDIRECT_WINDOWS,
  Store,
} from '../data/store';
import { Card } from '../ui/card';
import { Field } from '../ui/field';
import { MoneyPipe } from '../data/money.pipe';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { ComdirectSync } from './comdirect-sync';
import { AppLock } from '../lock/app-lock';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Toggle } from '../ui/toggle';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';

const EMPTY_FORM: ComdirectCredentials = { clientId: '', clientSecret: '' };
const EMPTY_LOGIN: ComdirectLogin = { username: '', password: '' };

@Component({
  selector: 'app-comdirect-view',
  imports: [Checkbox, Toggle, Card, Field, Button, MoneyPipe, NgTemplateOutlet, TPipe, List, ListRow],
  styleUrl: './comdirect-view.css',
  templateUrl: './comdirect-view.html',
})
export class ComdirectView implements OnInit {
  private readonly bridge = inject(COMDIRECT);
  private readonly i18n = inject(I18n);
  private readonly lock = inject(AppLock);

  protected readonly supported = this.bridge !== null;
  /** The phone keystore opens with the device lock, so the form asks for no master password. */
  protected readonly askMaster = this.bridge?.usesMasterPassword !== false;
  protected readonly status = signal<ComdirectStatus | null>(null);
  private readonly failure = signal<{ code: string; message: string } | null>(null);
  /** Translated by code so it follows language switches; unknown codes show the main-process text. */
  protected readonly error = computed(() => this.describe(this.failure() ?? this.sync.error()));
  protected readonly sync = inject(ComdirectSync);
  private readonly store = inject(Store);
  protected readonly windows = COMDIRECT_WINDOWS;
  protected readonly allWindow = COMDIRECT_ALL_WINDOW;
  protected readonly windowDays = this.store.comdirectWindowDays;
  protected readonly background = this.store.comdirectBackground;
  protected readonly lastSyncTime = computed(() => {
    const at = this.sync.lastSyncAt();
    return at === null
      ? null
      : new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  });
  /** The newest deposits, so the user can see that incoming money was picked up. */
  protected readonly recentDeposits = computed(() =>
    [...this.store.deposits()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5),
  );
  /** Each held bank row next to the user's entry it probably duplicates, as display fields. */
  protected readonly pairs = computed(() => {
    const expenses = new Map(this.store.transactions().map((t) => [t.id, t]));
    const incomes = new Map(this.store.deposits().map((d) => [d.id, d]));
    return this.sync.conflicts().flatMap((conflict) => {
      const entry =
        conflict.kind === 'income' ? incomes.get(conflict.entryId) : expenses.get(conflict.entryId);
      if (!entry) return [];
      const label = 'payee' in entry ? entry.payee : entry.note;
      const sign = conflict.kind === 'income' ? 1 : -1;
      return [
        {
          conflict,
          date: entry.date,
          label,
          amountCents: entry.amountCents,
          bankAmountCents: sign * conflict.row.amountCents,
        },
      ];
    });
  });
  protected readonly isPhotoTan = (hint: string) => hint.startsWith('data:image/png;base64,');
  protected readonly busy = signal(false);
  protected readonly form = signal<ComdirectCredentials>({ ...EMPTY_FORM });
  protected readonly master = signal('');
  protected readonly masterRepeat = signal('');
  protected readonly unlockPassword = signal('');
  protected readonly login = signal<ComdirectLogin>({ ...EMPTY_LOGIN });
  protected readonly tan = signal('');
  protected readonly reconnectPassword = signal('');
  /** On the phone the app lock re-checks the user: biometrics when chosen there, else its password. */
  protected readonly reconnectNeedsPassword = computed(
    () => this.askMaster || !this.lock.options().biometric,
  );
  protected readonly reconnectLabel = computed(() =>
    this.askMaster ? 'comdirect.masterPasswordShort' : 'lock.password',
  );
  protected readonly canReconnect = computed(
    () => !!this.bridge?.reconnect && !!this.bridge.forgetLogin,
  );
  /** Zugangsnummer and PIN are stored; the main process reports only that fact. */
  protected readonly storedLogin = computed(() => {
    const s = this.status();
    return !!s && 'hasStoredLogin' in s && s.hasStoredLogin === true;
  });
  /** Ticked by default while a login is stored, so a normal sign-in does not drop it silently. */
  protected readonly remember = computed(() => this.login().remember ?? this.storedLogin());

  constructor() {
    // The periodic sync found the session gone: show the sign-in prompt for the real state.
    effect(() => {
      if (this.sync.needsSignIn() && this.bridge) {
        untracked(() => void this.run(() => this.bridge!.status()));
      }
    });
  }

  async ngOnInit(): Promise<void> {
    if (this.bridge) await this.run(() => this.bridge!.status());
  }

  protected patch(change: Partial<ComdirectCredentials>): void {
    this.form.update((f) => ({ ...f, ...change }));
  }

  protected patchLogin(change: Partial<ComdirectLogin>): void {
    this.login.update((l) => ({ ...l, ...change }));
  }

  protected saveCredentials(): Promise<void> {
    const credentials = this.form();
    const master = this.master();
    if (this.askMaster && master !== this.masterRepeat()) {
      this.failure.set({ code: 'PASSWORD_MISMATCH', message: '' });
      return Promise.resolve();
    }
    return this.run(async () => {
      const result = await this.bridge!.saveCredentials(credentials, master);
      // The main process keeps the secrets; do not leave them in the component.
      if (result.ok) {
        this.form.set({ ...EMPTY_FORM });
        this.master.set('');
        this.masterRepeat.set('');
      }
      return result;
    });
  }

  protected unlock(): Promise<void> {
    const password = this.unlockPassword();
    return this.run(async () => {
      const result = await this.bridge!.unlock(password);
      this.unlockPassword.set('');
      return result;
    });
  }

  /** Zugangsnummer and PIN go to the main process once and are not kept here. */
  protected startLogin(): Promise<void> {
    const typed = this.login();
    const login = this.canReconnect() ? { ...typed, remember: this.remember() } : typed;
    this.tan.set('');
    return this.run(async () => {
      const result = await this.bridge!.startLogin(login);
      this.login.set({ ...EMPTY_LOGIN });
      return result;
    });
  }

  /** The master password goes to the main process once and is not kept here. */
  protected async reconnect(): Promise<void> {
    if (!this.askMaster && !(await this.confirmOnPhone())) return;
    const secret = this.askMaster ? this.reconnectPassword() : undefined;
    this.tan.set('');
    return this.run(async () => {
      const result = await this.bridge!.reconnect!(secret);
      this.reconnectPassword.set('');
      return result;
    });
  }

  /** Biometrics when the user chose them for the app lock, otherwise the app lock password. */
  private async confirmOnPhone(): Promise<boolean> {
    this.failure.set(null);
    if (this.lock.options().biometric) {
      if (await this.lock.confirmBiometric(this.i18n.t('comdirect.reconnectReason'))) return true;
      this.failure.set({ code: 'APP_LOCK', message: this.i18n.t('lock.biometricFailed') });
      return false;
    }
    const password = this.reconnectPassword();
    this.reconnectPassword.set('');
    const result = await this.lock.confirmPassword(password);
    if (result === 'ok') return true;
    const seconds = Math.max(1, Math.ceil((this.lock.lockoutUntil() - Date.now()) / 1000));
    this.failure.set({
      code: 'APP_LOCK',
      message:
        result === 'wait' ? this.i18n.t('lock.wait', { seconds }) : this.i18n.t('lock.wrong'),
    });
    return false;
  }

  protected forgetLogin(): Promise<void> {
    return this.run(() => this.bridge!.forgetLogin!());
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

  protected syncNow(): Promise<void> {
    // Pressing the button without touching the list accepts the window it shows.
    if (!this.store.comdirectWindowChosen()) this.store.setComdirectWindowDays(this.windowDays());
    return this.sync.sync();
  }

  protected setBackground(enabled: boolean): void {
    this.sync.setBackground(enabled);
  }

  protected resolve(conflict: BankConflict, choice: BankConflictChoice): void {
    this.sync.resolve(conflict, choice);
  }

  protected setWindow(days: string): Promise<void> {
    return this.store.setComdirectWindowDays(Number(days)) ? this.sync.sync() : Promise.resolve();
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
        const before = this.status()?.state;
        this.status.set(result.status);
        // A fresh sign-in starts the sync; the TAN prompt itself never comes from the sync.
        if (result.status.state === 'active' && before && before !== 'active') {
          void this.sync.signedIn();
        } else if (before === 'locked' && result.status.state !== 'locked') {
          this.sync.unlocked();
        }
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

  private describe(failure: { code: string; message: string } | null): string | null {
    if (!failure) return null;
    const key =
      failure.code === 'NO_ANSWER' ? 'comdirect.noAnswer' : `comdirect.error.${failure.code}`;
    const text = this.i18n.t(key);
    return text === key ? failure.message : text;
  }
}

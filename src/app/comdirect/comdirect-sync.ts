import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { BankConflict, BankConflictChoice, BankImportResult, Store } from '../data/store';
import { COMDIRECT } from './comdirect-bridge';
import { I18n } from '../i18n/i18n';
import { KEEP_ALIVE } from '../platform/keep-alive';

/**
 * Every fetch refreshes the comdirect session. The access token lives about ten minutes, so an
 * hourly call let the session lapse between syncs; nine minutes keeps it inside that window while the app is open.
 */
export const SYNC_INTERVAL_MS = 9 * 60 * 1000;

/**
 * Errors after which only the comdirect view helps: a new TAN login, or the master password
 * when the vault is locked. The sync stops and waits; it never asks for either itself.
 */
const SIGN_IN_CODES = ['SIGNED_OUT', 'SESSION_EXPIRED', 'LOCKED'];

/**
 * Fetches the bank transactions and books them in the store: once after sign-in (or app start
 * with a stored session) and then every nine minutes while the app is open. When the session is gone the
 * timer stops and `needsSignIn` turns on; the comdirect view asks for the TAN, never this service.
 */
@Injectable({ providedIn: 'root' })
export class ComdirectSync {
  private readonly bridge = inject(COMDIRECT);
  private readonly store = inject(Store);
  private readonly keepAlive = inject(KEEP_ALIVE);
  private readonly i18n = inject(I18n);

  /** Raised by `reset`, so a sync that was already running does not book its rows afterwards. */
  private generation = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  /** A sync was asked for while one ran, for example after a window change. */
  private again = false;
  private readonly running = signal(false);
  private readonly finishedAt = signal<number | null>(null);
  private readonly failure = signal<{ code: string; message: string } | null>(null);
  private readonly outcome = signal<BankImportResult | null>(null);
  private readonly signInNeeded = signal(false);
  private readonly unlockNeeded = signal(false);
  private readonly held = signal<BankConflict[]>([]);
  private readonly balance = signal<number | null>(null);

  readonly syncing = this.running.asReadonly();
  /** When the last successful sync finished, epoch ms. Not kept across restarts. */
  readonly lastSyncAt = this.finishedAt.asReadonly();
  readonly lastResult = this.outcome.asReadonly();
  readonly error = this.failure.asReadonly();
  /** Bank purchases that look like the user's own entries and wait for a choice. */
  readonly conflicts = this.held.asReadonly();
  readonly needsSignIn = this.signInNeeded.asReadonly();
  /** The notice is about the locked vault, not an ended session: the master password is needed first. */
  readonly needsUnlock = this.unlockNeeded.asReadonly();
  /**
   * Total balance of the checking accounts in cents from the last successful fetch, `null` before
   * one or when the bank sent none. Kept in memory only: it is not stored or exported.
   */
  readonly balanceCents = this.balance.asReadonly();
  readonly available = computed(() => this.bridge !== null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /**
   * Call at app start: syncs now and periodically when a session is stored. A session that ended
   * while the app was closed raises `needsSignIn`, so the user hears about it instead of finding
   * stale data. The secret store is locked after every app start, so nothing can sync until the
   * user enters the master password; that raises the notice too.
   */
  async start(): Promise<void> {
    if (!this.bridge) return;
    const result = await this.bridge.status().catch(() => null);
    if (!result?.ok) return;
    if (result.status.state === 'active') await this.signedIn();
    else if (result.status.state === 'expired') this.signInNeeded.set(true);
    else if (result.status.state === 'locked') {
      this.unlockNeeded.set(true);
      this.signInNeeded.set(true);
    }
  }

  /** Call when the comdirect view reports an active session. */
  async signedIn(): Promise<void> {
    if (!this.bridge) return;
    this.signInNeeded.set(false);
    this.unlockNeeded.set(false);
    clearInterval(this.timer);
    this.timer = setInterval(() => void this.sync(), SYNC_INTERVAL_MS);
    await this.applyBackground();
    await this.sync();
  }

  /** The vault was unlocked but no session is left: the notice now asks for a TAN, not the password. */
  unlocked(): void {
    this.unlockNeeded.set(false);
  }

  /** Whether this platform can keep the app running in the background at all. */
  readonly backgroundAvailable = computed(
    () => !!this.bridge?.setBackground || this.keepAlive !== null,
  );

  /** The user's choice from the comdirect view; applies at once while a session is active. */
  setBackground(enabled: boolean): void {
    this.store.setComdirectBackground(enabled);
    if (this.timer !== undefined) void this.applyBackground();
    else void this.bridge?.setBackground?.(enabled).catch(() => {});
  }

  /**
   * Desktop: tells the main process whether it may hide to the tray. Android: starts or stops the
   * foreground service, which keeps the process running in the background and, after a swipe-away,
   * refreshes the session natively. Starting it also hands any native refresh back to this layer,
   * so callers wait for it before syncing. Nothing runs in the background until the user said yes.
   */
  private async applyBackground(): Promise<void> {
    const enabled = this.store.comdirectBackground() === true;
    void this.bridge?.setBackground?.(enabled).catch(() => {});
    if (!this.keepAlive) return;
    try {
      if (!enabled) {
        await this.keepAlive.stop();
        return;
      }
      await this.keepAlive.start({
        title: this.i18n.t('comdirect.keepAliveTitle'),
        text: this.i18n.t('comdirect.keepAliveText'),
        signInTitle: 'Kakeibo',
        signInText: this.i18n.t('comdirect.notice'),
      });
    } catch {
      // The sync still works while the app is open.
    }
  }

  /** One sync; a call during a running sync queues one follow-up. Also the "Sync now" button. */
  async sync(): Promise<void> {
    if (!this.bridge) return;
    if (this.running()) {
      this.again = true;
      return;
    }
    this.running.set(true);
    const generation = this.generation;
    try {
      // Before the user chose a window the fetch only keeps the session alive: one day, never booked.
      const chosen = this.store.comdirectWindowChosen();
      const result = await this.bridge.fetchTransactions(
        chosen ? this.store.comdirectWindowDays() : 1,
      );
      if (generation !== this.generation) return;
      if (result.ok) this.balance.set(result.balanceCents ?? null);
      if (result.ok && !chosen) {
        this.failure.set(null);
      } else if (result.ok) {
        const imported = this.store.importBankTransactions(result.rows);
        this.outcome.set(imported);
        this.held.set(imported.conflicts);
        this.finishedAt.set(Date.now());
        this.failure.set(null);
      } else if (SIGN_IN_CODES.includes(result.code)) {
        // The figure would look current while the session that delivered it is gone.
        this.balance.set(null);
        this.stop();
        this.unlockNeeded.set(result.code === 'LOCKED');
        this.signInNeeded.set(true);
        if (document.hidden && this.store.comdirectBackground() === true) this.notifyInBackground();
      } else {
        this.failure.set({ code: result.code, message: result.message });
      }
    } catch {
      if (generation === this.generation) this.failure.set({ code: 'NO_ANSWER', message: '' });
    } finally {
      if (generation === this.generation) this.running.set(false);
    }
    if (generation !== this.generation) return;
    if (this.again && !this.signInNeeded()) {
      this.again = false;
      await this.sync();
    }
    this.again = false;
  }

  /** Applies the user's choice to one held purchase; it leaves the list even when the entry is gone. */
  resolve(conflict: BankConflict, choice: BankConflictChoice): boolean {
    const done = this.store.resolveBankConflict(conflict, choice);
    this.held.update((list) => list.filter((c) => c !== conflict));
    return done;
  }

  /** Forgets the sync state and stops the periodic sync, after the comdirect login was deleted. */
  reset(): void {
    this.generation++;
    this.stop();
    this.again = false;
    this.running.set(false);
    this.finishedAt.set(null);
    this.failure.set(null);
    this.outcome.set(null);
    this.signInNeeded.set(false);
    this.unlockNeeded.set(false);
    this.held.set([]);
    this.balance.set(null);
  }

  private stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    void this.keepAlive?.stop().catch(() => {});
  }

  /** The banner is not visible while the app is in the background, so the system shows a notification. */
  private notifyInBackground(): void {
    void this.keepAlive
      ?.notify({ title: 'Kakeibo', text: this.i18n.t('comdirect.notice') })
      .catch(() => {});
  }
}

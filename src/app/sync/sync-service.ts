import { DOCUMENT } from '@angular/common';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { StoreData } from '../data/model';
import { STORAGE } from '../data/storage';
import { Store } from '../data/store';
import {
  createAppDataDrive,
  DeviceCode,
  DriveError,
  finishDeviceLogin,
  LoginFailedError,
  ReconnectNeededError,
  startDeviceLogin,
} from './google-drive';
import { WrongPassphraseError } from './sync-crypto';
import { createSyncConfig, EMPTY_SYNC_SETTINGS, SyncConfig, SyncSettings } from './sync-config';
import { clearLedger, loadLedger, saveLedger } from './sync-ledger';
import { createReceiptSync } from './sync-receipts';
import {
  CLOCK_SKEW_LIMIT_MS,
  clearReport,
  deviceId,
  deviceName,
  EMPTY_REPORT,
  loadReport,
  MAX_OVERWRITTEN,
  saveReport,
  SyncReport,
} from './sync-report';
import { PassphraseTooShortError, runSyncRound, SyncConflictError } from './sync-round';

/** Shortest passphrase for a new sync file; the file in Drive can be attacked offline. */
export const MIN_PASSPHRASE_LENGTH = 12;

/** Automatic syncs (start, return to the app) are at least this far apart. */
export const AUTO_SYNC_GAP_MS = 60_000;

/** A change of the data starts a sync after this quiet time, so quick edits make one upload. */
export const CHANGE_SYNC_DELAY_MS = 2_000;

/** What went wrong, as the view shows it. */
export type SyncProblem =
  | 'wrong-passphrase'
  | 'reconnect'
  | 'conflict'
  | 'login-denied'
  | 'login-expired'
  | 'incomplete'
  | 'passphrase-short'
  | 'failed';

/**
 * The device sync: settings, the Google login and the rounds that merge the data through the
 * encrypted file in Drive. Off by default; every step is the user's, nothing runs while it is off.
 */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly storage = inject(STORAGE);
  private readonly platform = this.storage.sync;
  private readonly store = inject(Store);
  private readonly doc = inject(DOCUMENT);
  private readonly config: SyncConfig | null = this.platform
    ? createSyncConfig(this.platform.secrets)
    : null;

  /** Whether this shell can sync at all; false in a plain browser. */
  readonly available = this.platform !== undefined;
  readonly settings = signal<SyncSettings>(EMPTY_SYNC_SETTINGS);
  readonly syncing = signal(false);
  /**
   * False until the first startup sync has finished or failed, so the UI does not act on data
   * that another device may have changed. Always true where sync does not exist.
   */
  readonly startupDone = signal(!this.config);
  readonly lastSyncAt = signal<number | null>(null);
  /** Last sync per device, overwritten records and clock difference from the last syncs. */
  readonly report = signal<SyncReport>(EMPTY_REPORT);
  /** The id of this device in the sync file; empty until the first sync. */
  readonly ownDeviceId = signal('');
  /** The other device whose clock is off by more than the limit, with the difference in minutes. */
  readonly clockWarning = computed(() => {
    const skew = this.report().clockSkew;
    if (!skew || Math.abs(skew.ms) <= CLOCK_SKEW_LIMIT_MS) return null;
    return {
      name: skew.deviceName,
      minutes: Math.round(Math.abs(skew.ms) / 60_000),
      ahead: skew.ms > 0,
    };
  });
  readonly problem = signal<SyncProblem | null>(null);
  /** What Google or the network answered when `problem` is 'failed'; shown so the cause is visible. */
  readonly problemDetail = signal<string | null>(null);
  /** The code the user enters at google.com/device while a login waits for approval. */
  readonly login = signal<DeviceCode | null>(null);

  private loginToken = 0;
  private lastAttempt = 0;
  private uploadTimer: ReturnType<typeof setTimeout> | null = null;
  /** A change came in while a sync ran; another sync follows. */
  private changedWhileSyncing = false;
  /** The data this service wrote into the store itself; it must not start another sync. */
  private adopted: StoreData | null = null;

  constructor() {
    effect(() => {
      const data = this.store.data();
      untracked(() => {
        if (data !== this.adopted && this.active) this.scheduleUpload();
      });
    });
  }

  /** Whether sync is switched on and logged in. */
  get active(): boolean {
    const s = this.settings();
    return s.enabled && s.refreshToken !== null;
  }

  /** Reads the settings and, when sync is on, syncs once and again whenever the app returns. */
  async start(): Promise<void> {
    if (!this.config) return;
    try {
      await this.startAndSync(this.config);
    } finally {
      this.startupDone.set(true);
    }
  }

  private async startAndSync(config: SyncConfig): Promise<void> {
    this.settings.set(await config.load());
    const local = this.doc.defaultView?.localStorage;
    if (local) {
      this.report.set(loadReport(local));
      this.ownDeviceId.set(deviceId(local));
    }
    this.doc.addEventListener('visibilitychange', () => {
      if (this.doc.visibilityState === 'visible') void this.autoSync();
      else this.flushPendingUpload();
    });
    this.doc.defaultView?.addEventListener('pagehide', () => this.flushPendingUpload());
    await this.autoSync();
  }

  async save(changes: Partial<SyncSettings>): Promise<void> {
    if (!this.config) return;
    await this.config.save(changes);
    this.settings.set(await this.config.load());
  }

  /** Switches sync on or off. Off keeps the login, so switching on again needs no new approval. */
  async setEnabled(enabled: boolean): Promise<void> {
    await this.save({ enabled });
    if (enabled && this.active) await this.syncNow();
  }

  /**
   * Starts the Google login. `login` shows the code; this resolves when the user approved, the
   * first sync has run, or the login failed (see `problem`). Needs client ID, secret and passphrase.
   */
  async connect(): Promise<void> {
    const { platform } = this;
    const s = this.settings();
    if (!platform || !s.clientId || !s.clientSecret || !s.passphrase) {
      this.problem.set('incomplete');
      return;
    }
    const token = ++this.loginToken;
    this.problem.set(null);
    this.problemDetail.set(null);
    try {
      const client = { clientId: s.clientId, clientSecret: s.clientSecret };
      const code = await startDeviceLogin(platform.fetch, client);
      this.login.set(code);
      const refreshToken = await finishDeviceLogin(platform.fetch, client, code, {
        cancelled: () => token !== this.loginToken,
      });
      this.login.set(null);
      await this.save({ refreshToken, enabled: true });
      await this.syncNow();
    } catch (err) {
      this.login.set(null);
      if (token !== this.loginToken) return;
      this.problemDetail.set(detailOf(err));
      this.problem.set(
        err instanceof LoginFailedError
          ? err.reason === 'expired'
            ? 'login-expired'
            : 'login-denied'
          : 'failed',
      );
    }
  }

  /** Empties the list of overwritten records after the user has seen it. */
  clearOverwritten(): void {
    this.updateReport({ ...this.report(), overwritten: [] });
  }

  private updateReport(report: SyncReport): void {
    this.report.set(report);
    const storage = this.doc.defaultView?.localStorage;
    if (storage) saveReport(storage, report);
  }

  /** Whether the shell opens the login page itself; otherwise the link's own `target` does. */
  readonly opensLoginPage = this.platform?.openLogin !== undefined;

  /** Opens Google's login page in the default browser; false when the shell could not. */
  async openLoginPage(url: string): Promise<boolean> {
    try {
      await this.platform?.openLogin?.(url);
    } catch {
      return false;
    }
    return true;
  }

  /** Copies text to the clipboard; false when neither the shell nor the web clipboard allows it. */
  async copyText(text: string): Promise<boolean> {
    try {
      if (this.platform?.copyText) await this.platform.copyText(text);
      else await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  cancelLogin(): void {
    this.loginToken++;
    this.login.set(null);
  }

  /** Removes the login and the saved settings on this device. The file in Drive stays. */
  async disconnect(): Promise<void> {
    this.cancelLogin();
    await this.config?.clear();
    this.clearLocalState();
  }

  /** For the app reset: forgets the ledger and the last sync time. Secrets are cleared by the storage. */
  clearLocalState(): void {
    this.cancelLogin();
    if (this.uploadTimer) clearTimeout(this.uploadTimer);
    this.uploadTimer = null;
    this.changedWhileSyncing = false;
    const storage = this.doc.defaultView?.localStorage;
    if (storage) {
      clearLedger(storage);
      clearReport(storage);
    }
    this.report.set(EMPTY_REPORT);
    this.lastSyncAt.set(null);
    this.problem.set(null);
    this.settings.set(EMPTY_SYNC_SETTINGS);
  }

  /** Runs one sync now; does nothing while another runs or when sync is not set up. */
  async syncNow(): Promise<void> {
    const { platform } = this;
    const s = this.settings();
    const storage = this.doc.defaultView?.localStorage;
    if (!platform || !storage || this.syncing() || !s.refreshToken) return;
    this.syncing.set(true);
    this.problem.set(null);
    this.problemDetail.set(null);
    this.lastAttempt = Date.now();
    try {
      const drive = createAppDataDrive({
        fetch: platform.fetch,
        client: { clientId: s.clientId, clientSecret: s.clientSecret },
        refreshToken: s.refreshToken,
      });
      const id = deviceId(storage);
      this.ownDeviceId.set(id);
      const result = await runSyncRound({
        drive,
        passphrase: s.passphrase,
        minPassphraseLength: MIN_PASSPHRASE_LENGTH,
        getData: () => this.store.data(),
        setData: (data) => {
          this.adopted = data;
          this.store.update(() => data);
        },
        loadLedger: () => loadLedger(storage),
        saveLedger: (ledger) => saveLedger(storage, ledger),
        now: () => Date.now(),
        device: { id, name: deviceName(id, this.doc.defaultView?.navigator.userAgent ?? '') },
        receipts: this.receiptSync(storage),
      });
      this.lastSyncAt.set(Date.now());
      const before = this.report();
      this.updateReport({
        devices: result.devices,
        overwritten: [...before.overwritten, ...result.overwritten].slice(-MAX_OVERWRITTEN),
        clockSkew: result.clockSkew ?? before.clockSkew,
      });
    } catch (err) {
      const problem = problemOf(err);
      this.problemDetail.set(problem === 'failed' ? detailOf(err) : null);
      this.problem.set(problem);
    } finally {
      this.syncing.set(false);
      if (this.changedWhileSyncing) {
        this.changedWhileSyncing = false;
        this.scheduleUpload();
      }
    }
  }

  private scheduleUpload(): void {
    if (this.uploadTimer) clearTimeout(this.uploadTimer);
    this.uploadTimer = setTimeout(() => {
      this.uploadTimer = null;
      if (!this.active) return;
      if (this.syncing()) this.changedWhileSyncing = true;
      else void this.syncNow();
    }, CHANGE_SYNC_DELAY_MS);
  }

  /**
   * The app is being hidden or closed: a change still waiting for its delay goes out now, since
   * the timer may not survive. Nothing is sent when every change has already been uploaded.
   */
  private flushPendingUpload(): void {
    if (!this.uploadTimer) return;
    clearTimeout(this.uploadTimer);
    this.uploadTimer = null;
    if (!this.active) return;
    if (this.syncing()) this.changedWhileSyncing = true;
    else void this.syncNow();
  }

  /** Receipt sync needs a platform that reads and stores receipt files; the browser has none. */
  private receiptSync(local: Storage) {
    const { readReceipt, saveReceipt } = this.storage;
    if (!readReceipt || !saveReceipt) return undefined;
    return createReceiptSync(
      {
        read: (path) => readReceipt.call(this.storage, path),
        save: (bytes, mime) => saveReceipt.call(this.storage, bytes, mime),
      },
      local,
    );
  }

  private async autoSync(): Promise<void> {
    if (!this.active || Date.now() - this.lastAttempt < AUTO_SYNC_GAP_MS) return;
    await this.syncNow();
  }
}

function detailOf(err: unknown): string | null {
  return err instanceof LoginFailedError || !(err instanceof Error) ? null : err.message;
}

function problemOf(err: unknown): SyncProblem {
  if (err instanceof WrongPassphraseError) return 'wrong-passphrase';
  if (err instanceof PassphraseTooShortError) return 'passphrase-short';
  if (err instanceof ReconnectNeededError) return 'reconnect';
  if (err instanceof SyncConflictError) return 'conflict';
  if (err instanceof DriveError && err.status === 401) return 'reconnect';
  return 'failed';
}

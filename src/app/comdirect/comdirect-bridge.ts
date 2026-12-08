import { inject, InjectionToken } from '@angular/core';
import { STORAGE } from '../data/storage';

export interface TanChallenge {
  /** How the bank delivers the TAN: `push` needs approval in the app, the others need typing. */
  type: 'push' | 'photo' | 'sms' | string;
  hint: string;
}

export type ComdirectStatus =
  | { state: 'keychain-unavailable' | 'no-credentials' | 'locked' }
  | { state: 'signed-out' | 'expired'; hasStoredLogin?: boolean }
  | { state: 'awaiting-tan'; challenge: TanChallenge; hasStoredLogin?: boolean }
  | { state: 'active'; sessionExpiresAt: number | null; hasStoredLogin?: boolean };

export type ComdirectResult =
  { ok: true; status: ComdirectStatus } | { ok: false; code: string; message: string };

/** A booked transaction from the bank; outgoing amounts are negative. */
export interface BankTransaction {
  reference: string;
  bookingDate: string;
  amountCents: number;
  /** Holder name of the other party; the first purpose field when the bank sends none. */
  payee: string;
  /** Purpose text without field markers; may be empty. */
  purpose: string;
}

export type ComdirectFetchResult =
  | { ok: true; rows: BankTransaction[]; balanceCents: number | null }
  | { ok: false; code: string; message: string };

/** Stored after the first save. Zugangsnummer and PIN are not part of it: see `ComdirectLogin`. */
export interface ComdirectCredentials {
  clientId: string;
  clientSecret: string;
}

/** Typed at a sign-in; stored only when `remember` is true. The PIN never comes back. */
export interface ComdirectLogin {
  username: string;
  password: string;
  remember?: boolean;
}

/**
 * Keeps the bank client credentials. They go in and never come back; the platform holds them in
 * a vault that the OS keychain and the master password protect.
 */
export interface SecretsApi {
  /** The first save also sets the master password; later saves ignore it. */
  saveCredentials(
    credentials: ComdirectCredentials,
    masterPassword: string,
  ): Promise<ComdirectResult>;
  /** Opens the vault after an app start; a wrong password fails with `WRONG_PASSWORD`. */
  unlock(masterPassword: string): Promise<ComdirectResult>;
  clear(): Promise<ComdirectResult>;
}

/** The comdirect session: status, the login with its TAN step, and the transaction fetch. */
export interface ComdirectBridge extends SecretsApi {
  /** `false` on the phone, where the device lock protects the keystore; the form then omits the master password. */
  readonly usesMasterPassword?: boolean;
  status(): Promise<ComdirectResult>;
  startLogin(login: ComdirectLogin): Promise<ComdirectResult>;
  confirmTan(tan: string): Promise<ComdirectResult>;
  cancelLogin(): Promise<ComdirectResult>;
  /**
   * Starts a TAN login from the stored Zugangsnummer and PIN. The platform checks the user again
   * first: the desktop with the master password, the phone with its own prompt (`secret` unused).
   */
  reconnect?(secret?: string): Promise<ComdirectResult>;
  /** Deletes the stored Zugangsnummer and PIN. */
  forgetLogin?(): Promise<ComdirectResult>;
  /** Booked transactions of the last `windowDays` days. Fails with `SIGNED_OUT` or `SESSION_EXPIRED` without a session. */
  fetchTransactions(windowDays: number): Promise<ComdirectFetchResult>;
  /** Desktop only: lets the app keep running in the tray while a session is active. Off until set. */
  setBackground?(enabled: boolean): Promise<void>;
}

/** `null` in a plain browser, where there is no keychain to hold the login. */
export const COMDIRECT = new InjectionToken<ComdirectBridge | null>('COMDIRECT', {
  providedIn: 'root',
  factory: () => inject(STORAGE).comdirect ?? null,
});

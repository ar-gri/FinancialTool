import { InjectionToken } from '@angular/core';

export interface TanChallenge {
  /** How the bank delivers the TAN: `push` needs approval in the app, the others need typing. */
  type: 'push' | 'photo' | 'sms' | string;
  hint: string;
}

export type ComdirectStatus =
  | { state: 'keychain-unavailable' | 'no-credentials' | 'locked' | 'signed-out' | 'expired' }
  | { state: 'awaiting-tan'; challenge: TanChallenge }
  | { state: 'active'; sessionExpiresAt: number | null };

export type ComdirectResult =
  { ok: true; status: ComdirectStatus } | { ok: false; code: string; message: string };

/** A booked transaction from the bank; outgoing amounts are negative. */
export interface BankTransaction {
  reference: string;
  bookingDate: string;
  amountCents: number;
  payee: string;
  text: string;
}

export type ComdirectFetchResult =
  { ok: true; rows: BankTransaction[] } | { ok: false; code: string; message: string };

export interface ComdirectCredentials {
  clientId: string;
  clientSecret: string;
  username: string;
  password: string;
}

/**
 * What the Electron preload script exposes as `window.kakeibo.comdirect`. Credentials go in and
 * never come back; the main process keeps them and the tokens in the OS keychain.
 */
export interface ComdirectBridge {
  status(): Promise<ComdirectResult>;
  saveCredentials(credentials: ComdirectCredentials): Promise<ComdirectResult>;
  clear(): Promise<ComdirectResult>;
  startLogin(): Promise<ComdirectResult>;
  confirmTan(tan: string): Promise<ComdirectResult>;
  cancelLogin(): Promise<ComdirectResult>;
  /** Booked transactions of the last `windowDays` days. Fails with `SIGNED_OUT` or `SESSION_EXPIRED` without a session. */
  fetchTransactions(windowDays: number): Promise<ComdirectFetchResult>;
}

/** `null` in a plain browser, where there is no keychain to hold the login. */
export const COMDIRECT = new InjectionToken<ComdirectBridge | null>('COMDIRECT', {
  providedIn: 'root',
  factory: () => window.kakeibo?.comdirect ?? null,
});

import { ComdirectCredentials, ComdirectStatus, TanChallenge } from './comdirect-bridge';
import { ComdirectClient, PendingLogin, Tokens } from './comdirect-client';

/**
 * Same guards as `electron/comdirect-session.js`: comdirect locks online banking after three
 * wrong PIN or TAN entries and after five TAN challenges without a correct TAN. The app stops
 * one step earlier and waits 30 seconds between starts. The counts live in memory.
 */
const MAX_FAILED_ENTRIES = 2;
const MAX_UNRESOLVED_CHALLENGES = 4;
const MIN_START_GAP_MS = 30_000;
/** Refresh slightly early so a token does not expire between the check and the request. */
const EXPIRY_SKEW_MS = 30_000;
/**
 * A sign-in keeps the session alive for at most 30 days, counted from the TAN. Refreshes carry
 * the end time over, so the keep-alive stops by itself and the session ends for safety.
 */
const MAX_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
/** Name of the keystore entry that holds the access and refresh token. */
export const SESSION_TOKEN = 'session';
const TOKENS = SESSION_TOKEN;

/** An error whose message is safe to show and log; it never carries client or token text. */
export class ComdirectError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ComdirectError';
  }
}

const BANK_UNREACHABLE = () =>
  new ComdirectError('BANK_UNREACHABLE', 'comdirect could not be reached.');
const SESSION_EXPIRED = () =>
  new ComdirectError('SESSION_EXPIRED', 'The comdirect session expired. Sign in again with a TAN.');
const SIGNED_OUT = () => new ComdirectError('SIGNED_OUT', 'Sign in to comdirect first.');
const TAN_FAILED = () =>
  new ComdirectError('TAN_FAILED', 'The TAN was not accepted. Start the login again.');

/** What the session needs from the keystore (`createKeystoreSecrets`). */
export interface SessionSecrets {
  readCredentials(): Promise<ComdirectCredentials | null>;
  saveToken(name: string, value: string): Promise<void>;
  readToken(name: string): Promise<string | null>;
  removeToken(name: string): Promise<void>;
}

export interface PhoneSession {
  status(): Promise<ComdirectStatus>;
  startLogin(login: { username: string; password: string }): Promise<ComdirectStatus>;
  confirmTan(tan: string): Promise<ComdirectStatus>;
  cancelLogin(): ComdirectStatus | Promise<ComdirectStatus>;
  /** Revokes the session at the bank as far as possible; the caller removes the keystore entries. */
  revokeQuietly(): Promise<void>;
  /**
   * Forgets in-memory state after the credentials were removed or replaced. Replacing keeps the
   * attempt counts, so saving again cannot clear a lockout guard; removing resets them.
   */
  reset(keepAttempts?: boolean): void;
  /** For unattended sync: never asks for a TAN, throws SESSION_EXPIRED when one is needed. */
  getAccessToken(): Promise<string>;
  expire(): Promise<void>;
}

/**
 * Login with TAN approval on the phone. Client id, secret and tokens live in the Android
 * Keystore (#31); Zugangsnummer and PIN are typed at every sign-in and never stored. The push
 * TAN app may run on the same device: the pending login stays in memory while the user
 * switches apps, and `confirmTan` is called when they come back.
 */
export function createPhoneSession(deps: {
  secrets: SessionSecrets;
  client: ComdirectClient;
  now?: () => number;
}): PhoneSession {
  const { secrets, client, now = Date.now } = deps;
  let pending: PendingLogin | null = null;
  let challenge: TanChallenge | null = null;
  let expired = false;
  let refreshing: Promise<Tokens> | null = null;
  /** Bumped when the account changes; results of calls started before that are discarded. */
  let generation = 0;
  let failedEntries = 0;
  let unresolvedStarts = 0;
  let lastStartAt: number | null = null;

  async function readTokens(): Promise<Tokens | null> {
    const text = await secrets.readToken(TOKENS);
    if (text === null) return null;
    try {
      const tokens = JSON.parse(text) as Tokens;
      return typeof tokens?.accessToken === 'string' && Number.isFinite(tokens.expiresAt)
        ? tokens
        : null;
    } catch {
      return null;
    }
  }

  const validTokens = (t: Tokens | undefined): t is Tokens =>
    typeof t?.accessToken === 'string' && Number.isFinite(t.expiresAt);
  const sessionOver = (t: Tokens) =>
    typeof t.sessionExpiresAt === 'number' && now() >= t.sessionExpiresAt;

  async function status(): Promise<ComdirectStatus> {
    if (!(await secrets.readCredentials())) return { state: 'no-credentials' };
    if (pending && challenge) return { state: 'awaiting-tan', challenge };
    const tokens = await readTokens();
    if (tokens && !sessionOver(tokens) && !expired) {
      return { state: 'active', sessionExpiresAt: tokens.sessionExpiresAt ?? null };
    }
    if (tokens || expired) {
      await secrets.removeToken(TOKENS);
      expired = true;
      return { state: 'expired' };
    }
    return { state: 'signed-out' };
  }

  async function revokeQuietly(): Promise<void> {
    try {
      let tokens = await readTokens();
      if (!tokens) return;
      if (now() >= tokens.expiresAt - EXPIRY_SKEW_MS) tokens = await client.refresh(tokens);
      await client.revoke(tokens);
    } catch {
      // Removing the login must work offline; the tokens expire at the bank on their own.
    }
  }

  function reset(keepAttempts = false): void {
    generation += 1;
    pending = null;
    challenge = null;
    expired = false;
    if (keepAttempts) return;
    failedEntries = 0;
    unresolvedStarts = 0;
    lastStartAt = null;
  }

  async function startLogin(login: { username: string; password: string }) {
    const startedIn = generation;
    const username = typeof login?.username === 'string' ? login.username.trim() : '';
    const password = typeof login?.password === 'string' ? login.password.trim() : '';
    if (!username || !password) {
      throw new ComdirectError('INVALID_CREDENTIALS', 'Enter your Zugangsnummer and PIN.');
    }
    const stored = await secrets.readCredentials();
    if (!stored) throw new ComdirectError('NO_CREDENTIALS', 'Save your comdirect login first.');
    // Check and reserve without an await in between, so concurrent calls cannot both pass.
    const startedAt = now();
    if (failedEntries >= MAX_FAILED_ENTRIES || unresolvedStarts >= MAX_UNRESOLVED_CHALLENGES) {
      throw new ComdirectError(
        'LOGIN_BLOCKED',
        'Too many sign-in attempts without success. Restart the app after checking your comdirect access.',
      );
    }
    if (lastStartAt !== null && startedAt - lastStartAt < MIN_START_GAP_MS) {
      throw new ComdirectError('LOGIN_TOO_SOON', 'Wait a moment before signing in again.');
    }
    const previousStartAt = lastStartAt;
    unresolvedStarts += 1;
    lastStartAt = startedAt;
    let started;
    try {
      started = await client.startLogin({ ...stored, username, password });
    } catch (err) {
      if ((err as { transient?: boolean })?.transient) {
        // The request never reached the bank, so it is no attempt.
        unresolvedStarts -= 1;
        lastStartAt = previousStartAt;
        throw BANK_UNREACHABLE();
      }
      failedEntries += 1;
      throw new ComdirectError('LOGIN_FAILED', 'comdirect rejected the login.');
    }
    if (startedIn !== generation) return status();
    pending = started.pending;
    challenge = started.challenge;
    return status();
  }

  /** Any failure drops the pending login: the user starts again, nothing retries by itself. */
  async function confirmTan(tan: string) {
    if (!pending) {
      throw new ComdirectError('NO_PENDING_LOGIN', 'There is no login waiting for a TAN.');
    }
    const current = pending;
    const startedIn = generation;
    pending = null;
    challenge = null;
    let tokens: Tokens;
    try {
      tokens = await client.completeLogin(current, typeof tan === 'string' ? tan.trim() : '');
    } catch (err) {
      if ((err as { transient?: boolean })?.transient) throw BANK_UNREACHABLE();
      failedEntries += 1;
      throw TAN_FAILED();
    }
    if (!validTokens(tokens)) {
      failedEntries += 1;
      throw TAN_FAILED();
    }
    failedEntries = 0;
    unresolvedStarts = 0;
    lastStartAt = null;
    if (startedIn !== generation) return status();
    const sessionExpiresAt = now() + MAX_SESSION_MS;
    tokens = {
      ...tokens,
      sessionExpiresAt: Math.min(tokens.sessionExpiresAt ?? Infinity, sessionExpiresAt),
    };
    await secrets.saveToken(TOKENS, JSON.stringify(tokens));
    expired = false;
    return status();
  }

  function cancelLogin() {
    pending = null;
    challenge = null;
    return status();
  }

  async function expire(startedIn = generation): Promise<void> {
    if (startedIn !== generation) return;
    expired = true;
    await secrets.removeToken(TOKENS).catch(() => {});
  }

  async function refresh(tokens: Tokens, startedIn: number): Promise<Tokens> {
    let next: Tokens;
    try {
      next = await client.refresh(tokens);
      if (!validTokens(next)) throw new Error('invalid tokens');
    } catch (err) {
      // No connection or a bank outage says nothing about the session: keep the tokens.
      if ((err as { transient?: boolean })?.transient) {
        throw new ComdirectError('REFRESH_UNAVAILABLE', 'comdirect could not be reached.');
      }
      await expire(startedIn);
      throw SESSION_EXPIRED();
    }
    if (startedIn !== generation) throw SESSION_EXPIRED();
    next = { ...next, sessionExpiresAt: tokens.sessionExpiresAt };
    await secrets.saveToken(TOKENS, JSON.stringify(next));
    return next;
  }

  async function getAccessToken(): Promise<string> {
    if (expired) throw SESSION_EXPIRED();
    const startedIn = generation;
    const tokens = await readTokens();
    if (startedIn !== generation || !tokens) throw SIGNED_OUT();
    if (sessionOver(tokens)) {
      await secrets.removeToken(TOKENS);
      expired = true;
      throw SESSION_EXPIRED();
    }
    if (now() < tokens.expiresAt - EXPIRY_SKEW_MS) return tokens.accessToken;
    refreshing ??= refresh(tokens, startedIn).finally(() => {
      refreshing = null;
    });
    return (await refreshing).accessToken;
  }

  return {
    status,
    startLogin,
    confirmTan,
    cancelLogin,
    revokeQuietly,
    reset,
    getAccessToken,
    expire: () => expire(),
  };
}

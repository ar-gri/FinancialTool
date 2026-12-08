const CREDENTIALS_KEY = 'comdirect.credentials';
const TOKENS_KEY = 'comdirect.tokens';
/**
 * Zugangsnummer and PIN as JSON. Written only when the user ticked "remember" at a sign-in and
 * the bank accepted it; removed when they untick it, remove the login or reset the app.
 */
const LOGIN_KEY = 'comdirect.login';
/** Client id and secret. Zugangsnummer and PIN are stored only on request, under `LOGIN_KEY`. */
const CREDENTIAL_FIELDS = ['clientId', 'clientSecret'];
/**
 * comdirect locks online banking after three wrong PIN or TAN entries and after five TAN
 * challenges without a correct TAN in between. The app stops one step earlier: after two
 * rejected entries or four challenges without a success, and it waits 30 seconds between starts.
 * A faulty or manipulated renderer therefore cannot lock the account. Failed attempts that
 * never reached the bank (no connection) do not count. The counts live in memory: a restart
 * resets them, which is the safe default after the user fixed a lock on the comdirect website.
 */
const MAX_FAILED_ENTRIES = 2;
const MAX_UNRESOLVED_CHALLENGES = 4;
const MIN_START_GAP_MS = 30_000;
/**
 * Wrong master passwords add a growing wait: 1 s after the first, doubling up to 5 minutes. It
 * applies to `unlock` and `reconnect` alike and is counted in memory, so a restart resets it.
 * scrypt already slows every try; this caps what a faulty renderer can try per minute.
 */
const UNLOCK_BASE_DELAY_MS = 1_000;
const UNLOCK_MAX_DELAY_MS = 5 * 60_000;
/** Refresh slightly early so a token does not expire between the check and the request. */
const EXPIRY_SKEW_MS = 30_000;
/**
 * A sign-in keeps the session alive for at most 30 days, counted from the TAN. Refreshes carry
 * the end time over, so the keep-alive stops by itself and the session ends for safety.
 */
const MAX_SESSION_MS = 30 * 24 * 60 * 60 * 1000;

/** An error whose message is safe to show and log; it never carries client or token text. */
class ComdirectError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ComdirectError';
    this.code = code;
  }
}

const LOCKED = () => new ComdirectError('LOCKED', 'Unlock with your master password first.');

/** Turns the error codes of the secret store into errors whose message may reach the UI. */
function mapSecretsError(err) {
  if (err?.code === 'LOCKED') return LOCKED();
  if (err?.code === 'WRONG_PASSWORD') {
    return new ComdirectError('WRONG_PASSWORD', 'Wrong master password.');
  }
  if (err?.code === 'WEAK_PASSWORD') {
    return new ComdirectError('WEAK_PASSWORD', 'The master password needs at least 12 characters.');
  }
  return err;
}

const BANK_UNREACHABLE = () =>
  new ComdirectError('BANK_UNREACHABLE', 'comdirect could not be reached.');

const SESSION_EXPIRED = () =>
  new ComdirectError('SESSION_EXPIRED', 'The comdirect session expired. Sign in again with a TAN.');

/**
 * Comdirect login with TAN approval, kept apart from the HTTP calls.
 *
 * `client` is supplied by the API implementation (backlog #17):
 *   startLogin(credentials)      -> { pending, challenge: { type, hint } }
 *   completeLogin(pending, tan)  -> tokens
 *   refresh(tokens)              -> tokens; rejects when the session no longer allows it
 *   revoke(tokens)               -> void; ends the session at the bank (used by `clear`)
 * Tokens are `{ accessToken, refreshToken, expiresAt, sessionExpiresAt? }` with epoch-ms times.
 *
 * States: `no-credentials`, `locked`, `signed-out`, `awaiting-tan`, `active`, `expired`.
 * `locked` means a vault exists but the master password was not entered since the app started;
 * nothing is read and no API call is made until `unlock`. Only `startLogin` and `confirmTan`
 * cause a TAN request, and both are called from the UI. `startLogin` takes Zugangsnummer and
 * PIN as arguments and hands them to the client; they are never written anywhere.
 * `getAccessToken` is the entry point for unattended sync: it refreshes at most once per call
 * and otherwise throws SESSION_EXPIRED, so a stale session never turns into a retry loop.
 *
 * Client id, client secret and tokens go to `secrets` (keychain plus master password) only.
 * `status` returns no secrets.
 */
function createComdirectSession({ secrets, client, now = Date.now }) {
  let pending = null;
  let challenge = null;
  let expired = false;
  let refreshing = null;
  /** Bumped when the account changes; results of calls started before that are discarded. */
  let generation = 0;
  let failedEntries = 0;
  let unresolvedStarts = 0;
  let lastStartAt = null;
  let wrongPasswords = 0;
  let unlockQueue = Promise.resolve();
  let lastWrongPasswordAt = 0;

  function resetAttempts() {
    failedEntries = 0;
    unresolvedStarts = 0;
    lastStartAt = null;
  }

  async function readJson(key) {
    let text;
    try {
      text = await secrets.get(key);
    } catch (err) {
      throw mapSecretsError(err);
    }
    if (text === null) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  const validTokens = (tokens) =>
    typeof tokens?.accessToken === 'string' && Number.isFinite(tokens.expiresAt);

  const validLogin = (login) =>
    typeof login?.username === 'string' &&
    login.username !== '' &&
    typeof login?.password === 'string' &&
    login.password !== '';

  const sessionOver = (tokens) =>
    typeof tokens.sessionExpiresAt === 'number' && now() >= tokens.sessionExpiresAt;

  async function status() {
    if (!secrets.available()) return { state: 'keychain-unavailable' };
    if (!(await secrets.hasVault())) return { state: 'no-credentials' };
    if (!secrets.isUnlocked()) return { state: 'locked' };
    if (!(await readJson(CREDENTIALS_KEY))) return { state: 'no-credentials' };
    // A boolean only: the PIN never leaves this module.
    const hasStoredLogin = validLogin(await readJson(LOGIN_KEY));
    if (pending) return { state: 'awaiting-tan', challenge, hasStoredLogin };
    const tokens = await readJson(TOKENS_KEY);
    if (tokens && !sessionOver(tokens) && !expired) {
      return { state: 'active', sessionExpiresAt: tokens.sessionExpiresAt ?? null, hasStoredLogin };
    }
    if (tokens || expired) {
      await secrets.remove(TOKENS_KEY);
      expired = true;
      return { state: 'expired', hasStoredLogin };
    }
    return { state: 'signed-out', hasStoredLogin };
  }

  /**
   * Stores client id and secret. The first save also creates the vault with `masterPassword`;
   * later saves need the vault unlocked and ignore the password.
   */
  async function saveCredentials(credentials, masterPassword) {
    for (const field of CREDENTIAL_FIELDS) {
      if (typeof credentials?.[field] !== 'string' || credentials[field].trim() === '') {
        throw new ComdirectError('INVALID_CREDENTIALS', `Missing ${field}.`);
      }
    }
    const clean = Object.fromEntries(CREDENTIAL_FIELDS.map((f) => [f, credentials[f].trim()]));
    if (!(await secrets.hasVault())) {
      try {
        await secrets.initVault(masterPassword);
      } catch (err) {
        throw mapSecretsError(err);
      }
      // Only a new vault starts counting afresh; saving again must not clear a lockout guard.
      resetAttempts();
    } else if (!secrets.isUnlocked()) {
      throw LOCKED();
    }
    generation += 1;
    await secrets.set(CREDENTIALS_KEY, JSON.stringify(clean));
    await secrets.remove(TOKENS_KEY);
    pending = null;
    challenge = null;
    expired = false;
    return status();
  }

  /**
   * Ends the session at the bank as far as possible. Runs before the credentials are deleted,
   * because an expired access token must be refreshed first. Failures are ignored: removing
   * the login must work offline, and the tokens expire at the bank on their own.
   */
  async function revokeQuietly() {
    try {
      let tokens = await readJson(TOKENS_KEY);
      if (!tokens) return;
      if (now() >= tokens.expiresAt - EXPIRY_SKEW_MS) tokens = await client.refresh(tokens);
      await client.revoke(tokens);
    } catch {
      // see above
    }
  }

  async function unlock(password) {
    if (!(await secrets.hasVault())) {
      throw new ComdirectError('NO_CREDENTIALS', 'Save your comdirect login first.');
    }
    await checkMasterPassword(password);
    return status();
  }

  /**
   * Verifies the master password and unlocks the vault, throttled after wrong entries. Calls run
   * one after another, so a burst cannot pass the wait check before the first failure is counted.
   */
  function checkMasterPassword(password) {
    const run = unlockQueue.then(() => checkMasterPasswordNow(password));
    unlockQueue = run.catch(() => {});
    return run;
  }

  async function checkMasterPasswordNow(password) {
    if (wrongPasswords > 0) {
      const delay = Math.min(UNLOCK_BASE_DELAY_MS * 2 ** (wrongPasswords - 1), UNLOCK_MAX_DELAY_MS);
      const waitMs = lastWrongPasswordAt + delay - now();
      if (waitMs > 0) {
        throw new ComdirectError(
          'UNLOCK_TOO_SOON',
          `Too many wrong passwords. Try again in ${Math.ceil(waitMs / 1000)} seconds.`,
        );
      }
    }
    try {
      await secrets.unlock(password);
    } catch (err) {
      const mapped = mapSecretsError(err);
      if (mapped?.code === 'WRONG_PASSWORD') {
        wrongPasswords += 1;
        lastWrongPasswordAt = now();
      }
      if (mapped instanceof ComdirectError) throw mapped;
      throw new ComdirectError('UNLOCK_FAILED', 'The secret store could not be unlocked.');
    }
    wrongPasswords = 0;
  }

  /** Removes the vault with everything in it; a new login starts with a new master password. */
  async function clear() {
    generation += 1;
    resetAttempts();
    wrongPasswords = 0;
    await revokeQuietly();
    await secrets.destroy();
    pending = null;
    challenge = null;
    expired = false;
    return status();
  }

  async function startLogin(login) {
    const startedIn = generation;
    const username = typeof login?.username === 'string' ? login.username.trim() : '';
    const password = typeof login?.password === 'string' ? login.password.trim() : '';
    if (!username || !password) {
      throw new ComdirectError('INVALID_CREDENTIALS', 'Enter your Zugangsnummer and PIN.');
    }
    const stored = await readJson(CREDENTIALS_KEY);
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
      if (err?.transient) {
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
    await rememberLogin(login?.remember === true, { username, password });
    return status();
  }

  /**
   * Keeps or drops the login after the bank accepted it, so a mistyped PIN is never stored. A
   * failed write only means nothing is remembered; `status` shows the truth.
   */
  async function rememberLogin(remember, login) {
    try {
      if (remember) await secrets.set(LOGIN_KEY, JSON.stringify(login));
      else await secrets.remove(LOGIN_KEY);
    } catch {
      // see above
    }
  }

  /**
   * Starts a TAN login from the stored Zugangsnummer and PIN. The master password is asked
   * again for every reconnect, so someone at an unlocked app cannot start a login with the PIN
   * alone. Checking it unlocks a locked vault too. The attempt guards of `startLogin` apply. A
   * rejected stored login stays stored: the PIN may have changed at the bank, and the user
   * replaces it by signing in again with "remember" ticked.
   */
  async function reconnect(masterPassword) {
    if (!(await secrets.hasVault())) {
      throw new ComdirectError('NO_CREDENTIALS', 'Save your comdirect login first.');
    }
    await checkMasterPassword(typeof masterPassword === 'string' ? masterPassword : '');
    const stored = await readJson(LOGIN_KEY);
    if (!validLogin(stored)) {
      throw new ComdirectError('NO_STORED_LOGIN', 'No Zugangsnummer and PIN are stored.');
    }
    try {
      return await startLogin({
        username: stored.username,
        password: stored.password,
        remember: true,
      });
    } catch (err) {
      if (err?.code !== 'LOGIN_FAILED') throw err;
      throw new ComdirectError(
        'STORED_LOGIN_REJECTED',
        'comdirect rejected the stored login. Sign in with your Zugangsnummer and PIN again.',
      );
    }
  }

  /** Deletes the stored Zugangsnummer and PIN; the session itself is not touched. */
  async function forgetLogin() {
    // Removing needs no key, so this works while the vault is locked too.
    await secrets.remove(LOGIN_KEY);
    return status();
  }

  /** Any failure drops the pending login: the user starts again, nothing retries by itself. */
  async function confirmTan(tan) {
    if (!pending)
      throw new ComdirectError('NO_PENDING_LOGIN', 'There is no login waiting for a TAN.');
    const current = pending;
    const startedIn = generation;
    pending = null;
    challenge = null;
    let tokens;
    try {
      tokens = await client.completeLogin(current, typeof tan === 'string' ? tan.trim() : '');
    } catch (err) {
      if (err?.transient) throw BANK_UNREACHABLE();
      failedEntries += 1;
      throw new ComdirectError('TAN_FAILED', 'The TAN was not accepted. Start the login again.');
    }
    if (!validTokens(tokens)) {
      failedEntries += 1;
      throw new ComdirectError('TAN_FAILED', 'The TAN was not accepted. Start the login again.');
    }
    resetAttempts();
    if (startedIn !== generation) return status();
    const sessionExpiresAt = now() + MAX_SESSION_MS;
    tokens = {
      ...tokens,
      sessionExpiresAt: Math.min(tokens.sessionExpiresAt ?? Infinity, sessionExpiresAt),
    };
    await secrets.set(TOKENS_KEY, JSON.stringify(tokens));
    expired = false;
    return status();
  }

  function cancelLogin() {
    pending = null;
    challenge = null;
    return status();
  }

  /** Drops the tokens and marks the session expired; ignored when the account changed meanwhile. */
  async function expire(startedIn = generation) {
    if (startedIn !== generation) return;
    expired = true;
    await secrets.remove(TOKENS_KEY).catch(() => {});
  }

  async function refresh(tokens, startedIn) {
    let next;
    try {
      next = await client.refresh(tokens);
      if (!validTokens(next)) throw new Error('invalid tokens');
    } catch (err) {
      // No connection or a bank outage says nothing about the session: keep the tokens, try next time.
      if (err?.transient) {
        throw new ComdirectError('REFRESH_UNAVAILABLE', 'comdirect could not be reached.');
      }
      await expire(startedIn);
      throw SESSION_EXPIRED();
    }
    if (startedIn !== generation) throw SESSION_EXPIRED();
    next = { ...next, sessionExpiresAt: tokens.sessionExpiresAt };
    await secrets.set(TOKENS_KEY, JSON.stringify(next));
    return next;
  }

  /** For unattended sync. Never asks for a TAN; throws SESSION_EXPIRED when one is needed. */
  async function getAccessToken() {
    if (!secrets.isUnlocked()) throw LOCKED();
    if (expired) throw SESSION_EXPIRED();
    const startedIn = generation;
    const tokens = await readJson(TOKENS_KEY);
    if (startedIn !== generation)
      throw new ComdirectError('SIGNED_OUT', 'Sign in to comdirect first.');
    if (!tokens) throw new ComdirectError('SIGNED_OUT', 'Sign in to comdirect first.');
    if (sessionOver(tokens)) {
      await secrets.remove(TOKENS_KEY);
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
    saveCredentials,
    unlock,
    clear,
    startLogin,
    confirmTan,
    cancelLogin,
    forgetLogin,
    reconnect,
    getAccessToken,
    expire,
  };
}

module.exports = { createComdirectSession, ComdirectError, CREDENTIALS_KEY };

const CREDENTIALS_KEY = 'comdirect.credentials';
const TOKENS_KEY = 'comdirect.tokens';
const CREDENTIAL_FIELDS = ['clientId', 'clientSecret', 'username', 'password'];
/** Refresh slightly early so a token does not expire between the check and the request. */
const EXPIRY_SKEW_MS = 30_000;

/** An error whose message is safe to show and log; it never carries client or token text. */
class ComdirectError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ComdirectError';
    this.code = code;
  }
}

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
 * States: `no-credentials`, `signed-out`, `awaiting-tan`, `active`, `expired`.
 * Only `startLogin` and `confirmTan` cause a TAN request, and both are called from the UI.
 * `getAccessToken` is the entry point for unattended sync: it refreshes at most once per call
 * and otherwise throws SESSION_EXPIRED, so a stale session never turns into a retry loop.
 *
 * Credentials and tokens go to `secrets` (the OS keychain) only. `status` returns no secrets.
 */
function createComdirectSession({ secrets, client, now = Date.now }) {
  let pending = null;
  let challenge = null;
  let expired = false;
  let refreshing = null;
  /** Bumped when the account changes; results of calls started before that are discarded. */
  let generation = 0;

  async function readJson(key) {
    const text = await secrets.get(key);
    if (text === null) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  const validTokens = (tokens) =>
    typeof tokens?.accessToken === 'string' && Number.isFinite(tokens.expiresAt);

  const sessionOver = (tokens) =>
    typeof tokens.sessionExpiresAt === 'number' && now() >= tokens.sessionExpiresAt;

  async function status() {
    if (!secrets.available()) return { state: 'keychain-unavailable' };
    if (!(await readJson(CREDENTIALS_KEY))) return { state: 'no-credentials' };
    if (pending) return { state: 'awaiting-tan', challenge };
    const tokens = await readJson(TOKENS_KEY);
    if (tokens && !sessionOver(tokens) && !expired) {
      return { state: 'active', sessionExpiresAt: tokens.sessionExpiresAt ?? null };
    }
    if (tokens || expired) {
      await secrets.remove(TOKENS_KEY);
      expired = true;
      return { state: 'expired' };
    }
    return { state: 'signed-out' };
  }

  async function saveCredentials(credentials) {
    for (const field of CREDENTIAL_FIELDS) {
      if (typeof credentials?.[field] !== 'string' || credentials[field].trim() === '') {
        throw new ComdirectError('INVALID_CREDENTIALS', `Missing ${field}.`);
      }
    }
    const clean = Object.fromEntries(CREDENTIAL_FIELDS.map((f) => [f, credentials[f].trim()]));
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

  async function clear() {
    generation += 1;
    await revokeQuietly();
    await secrets.remove(CREDENTIALS_KEY);
    await secrets.remove(TOKENS_KEY);
    pending = null;
    challenge = null;
    expired = false;
    return status();
  }

  async function startLogin() {
    const startedIn = generation;
    const credentials = await readJson(CREDENTIALS_KEY);
    if (!credentials)
      throw new ComdirectError('NO_CREDENTIALS', 'Save your comdirect login first.');
    let started;
    try {
      started = await client.startLogin(credentials);
    } catch {
      throw new ComdirectError('LOGIN_FAILED', 'comdirect rejected the login.');
    }
    if (startedIn !== generation) return status();
    pending = started.pending;
    challenge = started.challenge;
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
    } catch {
      throw new ComdirectError('TAN_FAILED', 'The TAN was not accepted. Start the login again.');
    }
    if (!validTokens(tokens)) {
      throw new ComdirectError('TAN_FAILED', 'The TAN was not accepted. Start the login again.');
    }
    if (startedIn !== generation) return status();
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
    await secrets.set(TOKENS_KEY, JSON.stringify(next));
    return next;
  }

  /** For unattended sync. Never asks for a TAN; throws SESSION_EXPIRED when one is needed. */
  async function getAccessToken() {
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
    clear,
    startLogin,
    confirmTan,
    cancelLogin,
    getAccessToken,
    expire,
  };
}

module.exports = { createComdirectSession, ComdirectError, CREDENTIALS_KEY };

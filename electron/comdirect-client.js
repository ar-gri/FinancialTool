const { purposeFields, joinPurpose } = require('./purpose-text');

const BASE = 'https://api.comdirect.de';
const TOKEN_URL = `${BASE}/oauth/token`;
const REVOKE_URL = `${BASE}/oauth/revoke`;
const SESSIONS_URL = `${BASE}/api/session/clients/user/v1/sessions`;
const ACCOUNTS_URL = `${BASE}/api/banking/clients/user/v2/accounts/balances`;

/** Safety limit for the transaction paging loop: 500 pages are 10000 rows at 20 per page. */
const MAX_PAGES = 500;

const TAN_TYPES = { M_TAN: 'sms', P_TAN: 'photo', P_TAN_PUSH: 'push' };

/**
 * Carries only the HTTP status, never the response body, which may echo credentials.
 * `transient` marks failures that say nothing about the session: no connection (status 0),
 * a server error or rate limiting.
 */
class ComdirectHttpError extends Error {
  constructor(status) {
    super(`comdirect request failed with status ${status}`);
    this.name = 'ComdirectHttpError';
    this.status = status;
    this.transient = status === 0 || status === 429 || status >= 500;
  }
}

/** Parses an `AmountString` such as `-12.5` into integer cents without floating-point maths. */
function parseCents(value) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) return null;
  const cents = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0') || 0);
  return Number.isSafeInteger(cents) ? (match[1] ? -cents : cents) : null;
}

/**
 * HTTP calls to the comdirect REST API (spec April 2020, chapters 2, 3.1.1 and 4).
 *
 * Login is the OAuth password grant, then a session TAN: `startLogin` requests the TAN
 * challenge, `completeLogin` activates the session TAN and swaps the token for a banking token
 * (`cd_secondary`). `refresh` keeps the session TAN valid. All three match the `client` shape
 * that `createComdirectSession` expects. `readCredentials` supplies client id and secret to
 * `refresh`, because the session passes it only the tokens.
 *
 * Errors carry an HTTP status and no response text.
 */
function createComdirectClient({ fetch: doFetch = fetch, readCredentials, now = Date.now }) {
  /** One id per client lifetime ties the requests together; the request id is unique per call. */
  const clientSessionId = crypto.randomUUID().replaceAll('-', '');
  let counter = 0;

  function requestInfo() {
    counter = (counter + 1) % 1_000_000;
    const requestId = String((now() % 1000) * 1_000_000 + counter).padStart(9, '0');
    return JSON.stringify({ clientRequestId: { sessionId: clientSessionId, requestId } });
  }

  async function send(url, { method = 'GET', headers = {}, body, signal } = {}) {
    let res;
    try {
      res = await doFetch(url, {
        method,
        headers: { Accept: 'application/json', ...headers },
        body,
        signal,
      });
    } catch {
      throw new ComdirectHttpError(0);
    }
    if (!res.ok) throw new ComdirectHttpError(res.status);
    return res;
  }

  async function tokenRequest(form) {
    const res = await send(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
    });
    const json = await res.json();
    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token,
      expiresAt: now() + Number(json.expires_in) * 1000,
    };
  }

  const apiHeaders = (accessToken, extra = {}) => ({
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    'x-http-request-info': requestInfo(),
    ...extra,
  });

  async function startLogin(credentials) {
    const first = await tokenRequest({
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      grant_type: 'password',
      username: credentials.username,
      password: credentials.password,
    });
    const sessions = await (
      await send(SESSIONS_URL, { headers: apiHeaders(first.accessToken) })
    ).json();
    const identifier = (Array.isArray(sessions) ? sessions[0] : sessions)?.identifier;
    if (!identifier) throw new ComdirectHttpError(422);

    const res = await send(`${SESSIONS_URL}/${identifier}/validate`, {
      method: 'POST',
      headers: apiHeaders(first.accessToken),
      body: JSON.stringify({ identifier, sessionTanActive: true, activated2FA: true }),
    });
    const info = JSON.parse(res.headers.get('x-once-authentication-info') ?? 'null');
    if (!info?.id) throw new ComdirectHttpError(422);

    const type = TAN_TYPES[info.typ] ?? 'unknown';
    const hint =
      type === 'photo'
        ? `data:image/png;base64,${info.challenge}`
        : type === 'sms'
          ? `A TAN was sent to ${info.challenge}.`
          : 'Approve the login in the comdirect photoTAN app.';
    return {
      pending: { accessToken: first.accessToken, identifier, challengeId: info.id, type },
      challenge: { type, hint },
    };
  }

  async function completeLogin(pending, tan) {
    const credentials = await readCredentials();
    const once = { 'x-once-authentication-info': JSON.stringify({ id: pending.challengeId }) };
    if (pending.type !== 'push') once['x-once-authentication'] = String(tan);
    await send(`${SESSIONS_URL}/${pending.identifier}`, {
      method: 'PATCH',
      headers: apiHeaders(pending.accessToken, once),
      body: JSON.stringify({
        identifier: pending.identifier,
        sessionTanActive: true,
        activated2FA: true,
      }),
    });
    return tokenRequest({
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      grant_type: 'cd_secondary',
      token: pending.accessToken,
    });
  }

  async function refresh(tokens) {
    const credentials = await readCredentials();
    return tokenRequest({
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
    });
  }

  /**
   * Invalidates the access token, its refresh token and the session TAN (spec 3.1.2). The time
   * limit keeps "remove login" from hanging when the bank does not answer.
   */
  async function revoke(tokens) {
    await send(REVOKE_URL, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Bearer ${tokens.accessToken}`,
      },
      signal: AbortSignal.timeout(5000),
    });
  }

  /**
   * Checking accounts (`CA`); savings and securities accounts are not synced. `balanceCents` is
   * the account balance in EUR, or `null` when the bank sends none or one in another currency.
   */
  async function listAccounts(accessToken) {
    const json = await (await send(ACCOUNTS_URL, { headers: apiHeaders(accessToken) })).json();
    return (json.values ?? [])
      .filter((v) => v.account?.accountType?.key === 'CA')
      .map((v) => {
        const balance = v.balanceEUR ?? v.balance;
        return {
          accountId: v.accountId,
          balanceCents: balance?.unit === 'EUR' ? parseCents(balance.value) : null,
        };
      });
  }

  /**
   * Booked transactions of one account, newest first as delivered. The API answers with one
   * page (20 rows) per request, so this follows `paging-first` until a page is empty, adds
   * nothing new, or holds only rows booked before `since` (`YYYY-MM-DD`). Rows without a
   * reference, a booking date or a EUR amount are dropped: they cannot be deduplicated or booked.
   */
  async function listTransactions(accessToken, accountId, since = '') {
    const base = `${BASE}/api/banking/v1/accounts/${encodeURIComponent(accountId)}/transactions?transactionState=BOOKED`;
    const rows = [];
    const seen = new Set();
    let first = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const url = first === 0 ? base : `${base}&paging-first=${first}`;
      const json = await (await send(url, { headers: apiHeaders(accessToken) })).json();
      const values = json.values ?? [];
      if (values.length === 0) break;
      first += values.length;
      let added = 0;
      for (const t of values) {
        const amountCents = parseCents(t.amount?.value);
        if (!t.reference || !t.bookingDate || amountCents === null || t.amount?.unit !== 'EUR')
          continue;
        if (seen.has(t.reference)) continue;
        seen.add(t.reference);
        added++;
        const other = amountCents < 0 ? t.creditor : (t.remitter ?? t.debtor);
        const fields = purposeFields(String(t.remittanceInfo ?? ''));
        const holder = String(other?.holderName ?? '').trim();
        rows.push({
          reference: t.reference,
          bookingDate: t.bookingDate,
          amountCents,
          payee: holder || (fields[0] ?? ''),
          // Without a holder name the first field is the payee; do not repeat it as purpose.
          purpose: joinPurpose(holder ? fields : fields.slice(1)),
        });
      }
      const matches = json.paging?.matches;
      if (Number.isInteger(matches) && first >= matches) break;
      if (added === 0) break;
      if (since && values.every((t) => t.bookingDate && t.bookingDate < since)) break;
    }
    return rows;
  }

  return { startLogin, completeLogin, refresh, revoke, listAccounts, listTransactions };
}

module.exports = { createComdirectClient, ComdirectHttpError, parseCents };

const { ComdirectError } = require('./comdirect-session');

const MAX_WINDOW_DAYS = 3650;
const DAY_MS = 86_400_000;

const isoDate = (ms) => {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Sum of the checking account balances; `null` when no account reports one. */
function totalBalance(accounts) {
  const known = accounts.map((a) => a.balanceCents).filter((c) => Number.isSafeInteger(c));
  return known.length === 0 ? null : known.reduce((sum, c) => sum + c, 0);
}

/**
 * Fetches booked transactions and the balance of the checking accounts, for the renderer to book
 * and show: `{ rows, balanceCents }`.
 *
 * The client pages through each account until the window is covered, and this service keeps
 * rows booked within the last `windowDays` days. Overlap between calls is harmless:
 * the store deduplicates by `reference`.
 *
 * The token always comes from `session.getAccessToken()`. `SIGNED_OUT` and `SESSION_EXPIRED`
 * pass through unchanged so the caller can stop and leave the sign-in to the UI; there is no
 * retry and no TAN request here. Concurrent calls for the same window share one fetch.
 */
function createComdirectSync({ session, client, now = Date.now }) {
  const inflight = new Map();

  async function run(windowDays) {
    const accessToken = await session.getAccessToken();
    const cutoff = isoDate(now() - windowDays * DAY_MS);
    try {
      const accounts = await client.listAccounts(accessToken);
      const lists = [];
      for (const { accountId } of accounts) {
        lists.push(await client.listTransactions(accessToken, accountId, cutoff));
      }
      return {
        rows: lists.flat().filter((row) => row.bookingDate >= cutoff),
        balanceCents: totalBalance(accounts),
      };
    } catch (err) {
      // The bank refused a token that looked valid: the session is over, only a new TAN helps.
      if (err?.status === 401) {
        await session.expire();
        throw new ComdirectError(
          'SESSION_EXPIRED',
          'The comdirect session expired. Sign in again with a TAN.',
        );
      }
      if (err?.transient) {
        throw new ComdirectError('REFRESH_UNAVAILABLE', 'comdirect could not be reached.');
      }
      throw new ComdirectError('SYNC_FAILED', 'Could not fetch transactions from comdirect.');
    }
  }

  function fetchTransactions(windowDays) {
    if (!Number.isInteger(windowDays) || windowDays < 1 || windowDays > MAX_WINDOW_DAYS) {
      return Promise.reject(
        new ComdirectError('INVALID_WINDOW', `Choose 1 to ${MAX_WINDOW_DAYS} days.`),
      );
    }
    const running = inflight.get(windowDays);
    if (running) return running;
    const promise = run(windowDays).finally(() => inflight.delete(windowDays));
    inflight.set(windowDays, promise);
    return promise;
  }

  return { fetchTransactions };
}

module.exports = { createComdirectSync, totalBalance, MAX_WINDOW_DAYS };

import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { createComdirectSync } = require('./comdirect-sync.js');
const { ComdirectError } = require('./comdirect-session.js');

// 2026-12-01 noon, local time.
const NOW = new Date(2026, 11, 1, 12).getTime();
const row = (reference, bookingDate, amountCents = -500) => ({
  reference,
  bookingDate,
  amountCents,
  payee: 'x',
  text: '',
});

let session;
let client;
let sync;
beforeEach(() => {
  session = { getAccessToken: vi.fn(async () => 'token') };
  client = {
    listAccounts: vi.fn(async () => [
      { accountId: 'a', balanceCents: 150000 },
      { accountId: 'b', balanceCents: -2550 },
    ]),
    listTransactions: vi.fn(async (_t, id) =>
      id === 'a'
        ? [row('r1', '2026-11-30'), row('r2', '2026-09-01')]
        : [row('r3', '2026-11-02', 100000)],
    ),
  };
  sync = createComdirectSync({ session, client, now: () => NOW });
});

describe('fetchTransactions', () => {
  it('merges accounts and keeps rows inside the window', async () => {
    const { rows, balanceCents } = await sync.fetchTransactions(30);
    expect(rows.map((r) => r.reference)).toEqual(['r1', 'r3']);
    expect(balanceCents).toBe(147450);
    expect(client.listTransactions).toHaveBeenCalledWith('token', 'a', '2026-11-01');
    expect(client.listTransactions).toHaveBeenCalledWith('token', 'b', '2026-11-01');
  });

  it('includes the cutoff day itself', async () => {
    client.listAccounts = vi.fn(async () => [{ accountId: 'a' }]);
    client.listTransactions = vi.fn(async () => [
      row('edge', '2026-11-01'),
      row('old', '2026-10-31'),
    ]);
    const { rows } = await sync.fetchTransactions(30);
    expect(rows.map((r) => r.reference)).toEqual(['edge']);
  });

  it('returns an empty list when there are no accounts or no rows', async () => {
    client.listAccounts = vi.fn(async () => []);
    expect(await sync.fetchTransactions(90)).toEqual({ rows: [], balanceCents: null });
  });

  it('ignores accounts without a balance and reports null when none has one', async () => {
    client.listAccounts = vi.fn(async () => [
      { accountId: 'a', balanceCents: 1000 },
      { accountId: 'b', balanceCents: null },
    ]);
    expect((await sync.fetchTransactions(30)).balanceCents).toBe(1000);
    client.listAccounts = vi.fn(async () => [{ accountId: 'a', balanceCents: null }]);
    expect((await sync.fetchTransactions(31)).balanceCents).toBeNull();
  });

  it('shares one fetch between concurrent calls for the same window', async () => {
    const [a, b] = await Promise.all([sync.fetchTransactions(30), sync.fetchTransactions(30)]);
    expect(a).toBe(b);
    expect(client.listAccounts).toHaveBeenCalledTimes(1);
    await sync.fetchTransactions(30);
    expect(client.listAccounts).toHaveBeenCalledTimes(2);
  });

  it('lets a failed fetch be retried by the next call', async () => {
    client.listAccounts.mockRejectedValueOnce(new Error('network'));
    await expect(sync.fetchTransactions(30)).rejects.toMatchObject({ code: 'SYNC_FAILED' });
    expect((await sync.fetchTransactions(30)).rows).toHaveLength(2);
  });

  it('passes SESSION_EXPIRED and SIGNED_OUT through without calling the API', async () => {
    for (const code of ['SESSION_EXPIRED', 'SIGNED_OUT']) {
      session.getAccessToken.mockRejectedValueOnce(new ComdirectError(code, 'x'));
      await expect(sync.fetchTransactions(30)).rejects.toMatchObject({ code });
    }
    expect(client.listAccounts).not.toHaveBeenCalled();
  });

  it('expires the session when the bank answers 401', async () => {
    session.expire = vi.fn(async () => {});
    client.listAccounts.mockRejectedValueOnce(Object.assign(new Error('x'), { status: 401 }));
    await expect(sync.fetchTransactions(30)).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    expect(session.expire).toHaveBeenCalledTimes(1);
  });

  it('reports an unreachable bank without touching the session', async () => {
    session.expire = vi.fn();
    client.listAccounts.mockRejectedValueOnce(Object.assign(new Error('x'), { transient: true }));
    await expect(sync.fetchTransactions(30)).rejects.toMatchObject({ code: 'REFRESH_UNAVAILABLE' });
    expect(session.expire).not.toHaveBeenCalled();
  });

  it('hides API error text behind a fixed message', async () => {
    client.listAccounts.mockRejectedValueOnce(new Error('Bearer secret-token'));
    const error = await sync.fetchTransactions(30).catch((e) => e);
    expect(error.message).not.toContain('secret-token');
  });

  it.each([0, -1, 3651, 1.5, NaN, '30', undefined])('rejects window %s', async (days) => {
    await expect(sync.fetchTransactions(days)).rejects.toMatchObject({ code: 'INVALID_WINDOW' });
    expect(session.getAccessToken).not.toHaveBeenCalled();
  });
});

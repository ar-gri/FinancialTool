import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createComdirectClient, parseCents } = createRequire(import.meta.url)(
  './comdirect-client.js',
);

const CREDENTIALS = { clientId: 'id', clientSecret: 'secret', username: 'user', password: 'pw' };

function reply(body, { status = 200, headers = {} } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
  };
}

const TOKEN = { access_token: 'a1', refresh_token: 'r1', expires_in: 599 };

let doFetch;
let client;
beforeEach(() => {
  doFetch = vi.fn();
  client = createComdirectClient({
    fetch: doFetch,
    readCredentials: async () => CREDENTIALS,
    now: () => 1_000_000,
  });
});

const formOf = (call) => Object.fromEntries(new URLSearchParams(call[1].body));

describe('parseCents', () => {
  it('parses signed decimal strings exactly', () => {
    expect(parseCents('12.5')).toBe(1250);
    expect(parseCents('-0.07')).toBe(-7);
    expect(parseCents('-1234')).toBe(-123400);
    expect(parseCents('19.99')).toBe(1999);
  });

  it('rejects anything else', () => {
    expect(parseCents('1.234')).toBeNull();
    expect(parseCents('abc')).toBeNull();
    expect(parseCents(undefined)).toBeNull();
  });
});

describe('startLogin', () => {
  function mockLogin(challengeHeader) {
    doFetch
      .mockResolvedValueOnce(reply(TOKEN))
      .mockResolvedValueOnce(reply([{ identifier: 'sess-1' }]))
      .mockResolvedValueOnce(
        reply({}, { status: 201, headers: { 'x-once-authentication-info': challengeHeader } }),
      );
  }

  it('runs password grant, session lookup and validation, and returns the challenge', async () => {
    mockLogin(JSON.stringify({ id: 'ch-1', typ: 'P_TAN', challenge: 'QUJD' }));
    const result = await client.startLogin(CREDENTIALS);

    expect(formOf(doFetch.mock.calls[0])).toMatchObject({
      grant_type: 'password',
      username: 'user',
      password: 'pw',
      client_id: 'id',
    });
    expect(doFetch.mock.calls[1][1].headers.Authorization).toBe('Bearer a1');
    expect(doFetch.mock.calls[2][0]).toContain('/sessions/sess-1/validate');
    expect(result.challenge).toEqual({ type: 'photo', hint: 'data:image/png;base64,QUJD' });
    expect(result.pending).toMatchObject({ identifier: 'sess-1', challengeId: 'ch-1' });
  });

  it('maps push and sms challenges', async () => {
    mockLogin(JSON.stringify({ id: 'c', typ: 'P_TAN_PUSH' }));
    expect((await client.startLogin(CREDENTIALS)).challenge.type).toBe('push');
    mockLogin(JSON.stringify({ id: 'c', typ: 'M_TAN', challenge: '+49-160-99XXXX' }));
    const sms = await client.startLogin(CREDENTIALS);
    expect(sms.challenge).toEqual({ type: 'sms', hint: 'A TAN was sent to +49-160-99XXXX.' });
  });

  it('sends a client request id with a 9-digit request id', async () => {
    mockLogin(JSON.stringify({ id: 'c', typ: 'P_TAN_PUSH' }));
    await client.startLogin(CREDENTIALS);
    const info = JSON.parse(doFetch.mock.calls[1][1].headers['x-http-request-info']);
    expect(info.clientRequestId.sessionId).toMatch(/^[0-9a-f]{32}$/);
    expect(info.clientRequestId.requestId).toMatch(/^\d{9}$/);
  });

  it('throws an error without the response body when the login is rejected', async () => {
    doFetch.mockResolvedValueOnce(reply({ error: 'pw=secret' }, { status: 400 }));
    const error = await client.startLogin(CREDENTIALS).catch((e) => e);
    expect(error.status).toBe(400);
    expect(error.message).not.toContain('secret');
  });

  it('fails when the validation returns no challenge id', async () => {
    mockLogin('null');
    await expect(client.startLogin(CREDENTIALS)).rejects.toMatchObject({ status: 422 });
  });
});

describe('completeLogin', () => {
  const pending = { accessToken: 'a1', identifier: 'sess-1', challengeId: 'ch-1', type: 'sms' };

  it('activates the session with the TAN and returns the cd_secondary tokens', async () => {
    doFetch
      .mockResolvedValueOnce(reply({}))
      .mockResolvedValueOnce(reply({ ...TOKEN, access_token: 'a2', refresh_token: 'r2' }));
    const tokens = await client.completeLogin(pending, '123456');

    const patch = doFetch.mock.calls[0];
    expect(patch[1].method).toBe('PATCH');
    expect(patch[1].headers['x-once-authentication']).toBe('123456');
    expect(JSON.parse(patch[1].headers['x-once-authentication-info'])).toEqual({ id: 'ch-1' });
    expect(formOf(doFetch.mock.calls[1])).toMatchObject({
      grant_type: 'cd_secondary',
      token: 'a1',
    });
    expect(tokens).toEqual({
      accessToken: 'a2',
      refreshToken: 'r2',
      expiresAt: 1_000_000 + 599_000,
    });
  });

  it('sends no TAN for a push challenge', async () => {
    doFetch.mockResolvedValueOnce(reply({})).mockResolvedValueOnce(reply(TOKEN));
    await client.completeLogin({ ...pending, type: 'push' }, '');
    expect(doFetch.mock.calls[0][1].headers['x-once-authentication']).toBeUndefined();
  });

  it('rejects a wrong TAN and requests no token', async () => {
    doFetch.mockResolvedValueOnce(reply({}, { status: 422 }));
    await expect(client.completeLogin(pending, '000000')).rejects.toMatchObject({ status: 422 });
    expect(doFetch).toHaveBeenCalledTimes(1);
  });
});

describe('transient failures', () => {
  it('marks a lost connection and server errors as transient, client errors not', async () => {
    doFetch.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(client.refresh({ refreshToken: 'x' })).rejects.toMatchObject({
      status: 0,
      transient: true,
    });
    doFetch.mockResolvedValueOnce(reply({}, { status: 503 }));
    await expect(client.refresh({ refreshToken: 'x' })).rejects.toMatchObject({ transient: true });
    doFetch.mockResolvedValueOnce(reply({}, { status: 400 }));
    await expect(client.refresh({ refreshToken: 'x' })).rejects.toMatchObject({ transient: false });
  });
});

describe('refresh', () => {
  it('exchanges the refresh token using the stored client credentials', async () => {
    doFetch.mockResolvedValueOnce(reply({ ...TOKEN, access_token: 'a3', refresh_token: 'r3' }));
    const tokens = await client.refresh({ accessToken: 'a2', refreshToken: 'r2', expiresAt: 0 });
    expect(formOf(doFetch.mock.calls[0])).toEqual({
      client_id: 'id',
      client_secret: 'secret',
      grant_type: 'refresh_token',
      refresh_token: 'r2',
    });
    expect(tokens.accessToken).toBe('a3');
  });

  it('rejects when comdirect refuses the refresh token', async () => {
    doFetch.mockResolvedValueOnce(reply({}, { status: 400 }));
    await expect(client.refresh({ refreshToken: 'x' })).rejects.toMatchObject({ status: 400 });
  });
});

describe('revoke', () => {
  it('sends DELETE with the access token and a time limit', async () => {
    doFetch.mockResolvedValueOnce(reply({}, { status: 204 }));
    await client.revoke({ accessToken: 'a9', refreshToken: 'r9', expiresAt: 0 });
    const [url, init] = doFetch.mock.calls[0];
    expect(url).toBe('https://api.comdirect.de/oauth/revoke');
    expect(init.method).toBe('DELETE');
    expect(init.headers.Authorization).toBe('Bearer a9');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('rejects when the bank refuses', async () => {
    doFetch.mockResolvedValueOnce(reply({}, { status: 401 }));
    await expect(client.revoke({ accessToken: 'x' })).rejects.toMatchObject({ status: 401 });
  });
});

describe('listAccounts', () => {
  it('returns checking accounts only', async () => {
    doFetch.mockResolvedValueOnce(
      reply({
        values: [
          {
            accountId: 'g',
            account: { accountType: { key: 'CA' } },
            balance: { value: '1234.56', unit: 'EUR' },
          },
          { accountId: 's', account: { accountType: { key: 'DAS' } } },
        ],
      }),
    );
    expect(await client.listAccounts('a1')).toEqual([{ accountId: 'g', balanceCents: 123456 }]);
    expect(doFetch.mock.calls[0][0]).not.toContain('without-attr');
  });

  it('reads the balance in EUR, prefers balanceEUR and ignores other currencies', async () => {
    doFetch.mockResolvedValueOnce(
      reply({
        values: [
          {
            accountId: 'a',
            account: { accountType: { key: 'CA' } },
            balance: { value: '10', unit: 'USD' },
            balanceEUR: { value: '-9.5', unit: 'EUR' },
          },
          {
            accountId: 'b',
            account: { accountType: { key: 'CA' } },
            balance: { value: '10', unit: 'USD' },
          },
          { accountId: 'c', account: { accountType: { key: 'CA' } } },
        ],
      }),
    );
    expect(await client.listAccounts('a1')).toEqual([
      { accountId: 'a', balanceCents: -950 },
      { accountId: 'b', balanceCents: null },
      { accountId: 'c', balanceCents: null },
    ]);
  });
});

describe('listTransactions', () => {
  const row = (over) => ({
    reference: 'ref-1',
    bookingDate: '2026-11-30',
    amount: { value: '-12.50', unit: 'EUR' },
    creditor: { holderName: ' REWE ' },
    remittanceInfo: 'Einkauf\nKarte 1',
    ...over,
  });

  it('requests booked transactions and normalises rows', async () => {
    doFetch.mockResolvedValueOnce(
      reply({
        values: [
          row(),
          row({
            reference: 'ref-2',
            amount: { value: '2000.00', unit: 'EUR' },
            remitter: { holderName: 'Employer GmbH' },
            creditor: undefined,
          }),
        ],
      }),
    );
    doFetch.mockResolvedValueOnce(reply({ values: [] }));
    const rows = await client.listTransactions('a1', 'acc 1');
    expect(doFetch.mock.calls[0][0]).toContain(
      '/accounts/acc%201/transactions?transactionState=BOOKED',
    );
    expect(rows).toEqual([
      {
        reference: 'ref-1',
        bookingDate: '2026-11-30',
        amountCents: -1250,
        payee: 'REWE',
        purpose: 'Einkauf Karte 1',
      },
      {
        reference: 'ref-2',
        bookingDate: '2026-11-30',
        amountCents: 200000,
        payee: 'Employer GmbH',
        purpose: 'Einkauf Karte 1',
      },
    ]);
  });

  it('falls back to the first text line as payee and drops unusable rows', async () => {
    doFetch.mockResolvedValueOnce(
      reply({
        values: [
          row({ creditor: undefined }),
          row({ reference: undefined }),
          row({ bookingDate: null }),
          row({ amount: { value: '5.00', unit: 'USD' } }),
          row({ amount: { value: 'x', unit: 'EUR' } }),
        ],
      }),
    );
    doFetch.mockResolvedValueOnce(reply({ values: [] }));
    const rows = await client.listTransactions('a1', 'acc');
    expect(rows).toHaveLength(1);
    expect(rows[0].payee).toBe('Einkauf');
    expect(rows[0].purpose).toBe('Karte 1');
  });

  it('cleans SEPA field markers from the purpose text', async () => {
    doFetch.mockResolvedValueOnce(
      reply({
        values: [
          row({
            creditor: { holderName: 'PayPal Europe' },
            remittanceInfo: '01 1234 PP.1234.PP . ZALANDO 02Ihr Einkauf E03Mandatsref: M1',
          }),
        ],
      }),
    );
    doFetch.mockResolvedValueOnce(reply({ values: [] }));
    const rows = await client.listTransactions('a1', 'acc');
    expect(rows[0].payee).toBe('PayPal Europe');
    expect(rows[0].purpose).toBe('1234 PP.1234.PP . ZALANDO Ihr Einkauf · Mandatsref: M1');
  });

  it('follows the pages until one is empty', async () => {
    doFetch
      .mockResolvedValueOnce(reply({ values: [row({ reference: 'a' }), row({ reference: 'b' })] }))
      .mockResolvedValueOnce(reply({ values: [row({ reference: 'c' })] }))
      .mockResolvedValueOnce(reply({ values: [] }));
    const rows = await client.listTransactions('a1', 'acc');
    expect(rows.map((r) => r.reference)).toEqual(['a', 'b', 'c']);
    expect(doFetch.mock.calls[1][0]).toContain('&paging-first=2');
    expect(doFetch.mock.calls[2][0]).toContain('&paging-first=3');
  });

  it('stops paging once a page lies before the requested start day', async () => {
    doFetch
      .mockResolvedValueOnce(reply({ values: [row({ reference: 'a' })] }))
      .mockResolvedValueOnce(
        reply({ values: [row({ reference: 'b', bookingDate: '2026-01-01' })] }),
      );
    const rows = await client.listTransactions('a1', 'acc', '2026-06-01');
    expect(doFetch).toHaveBeenCalledTimes(2);
    expect(rows).toHaveLength(2);
  });

  it('stops when a page repeats rows it already returned', async () => {
    doFetch.mockResolvedValue(reply({ values: [row({ reference: 'a' })] }));
    const rows = await client.listTransactions('a1', 'acc');
    expect(rows).toHaveLength(1);
    expect(doFetch).toHaveBeenCalledTimes(2);
  });

  it('returns an empty list when there are no transactions', async () => {
    doFetch.mockResolvedValueOnce(reply({}));
    expect(await client.listTransactions('a1', 'acc')).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { createKeystoreSecrets, SecureStoragePlugin } from '../platform/keystore-secrets';
import { HttpFetch } from '../platform/native-http';
import { createComdirectClient } from './comdirect-client';
import { createPhoneComdirect } from './phone-comdirect';

function fakePlugin(entries = new Map<string, string>()): SecureStoragePlugin {
  return {
    async get({ key }) {
      if (!entries.has(key)) throw new Error('missing');
      return { value: entries.get(key)! };
    },
    async set({ key, value }) {
      entries.set(key, value);
    },
    async remove({ key }) {
      entries.delete(key);
    },
    async keys() {
      return { value: [...entries.keys()] };
    },
  };
}

type Call = { url: string; method: string; headers: Record<string, string>; body?: string };

/** A scripted comdirect API: answers by URL and grant type, records every call. */
function fakeBank(opts: { tanType?: string; refreshStatus?: number; offline?: boolean } = {}) {
  const calls: Call[] = [];
  let tokenCount = 0;
  const json = (data: unknown, status = 200, headers: Record<string, string> = {}) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (n: string) => headers[n.toLowerCase()] ?? null },
    json: async () => data,
  });
  const fetch: HttpFetch = async (url, init = {}) => {
    if (opts.offline) throw new Error('offline');
    const call = {
      url,
      method: init.method ?? 'GET',
      headers: init.headers ?? {},
      body: init.body,
    };
    calls.push(call);
    if (url.endsWith('/oauth/token')) {
      const grant = new URLSearchParams(init.body).get('grant_type');
      if (grant === 'refresh_token' && opts.refreshStatus) return json({}, opts.refreshStatus);
      tokenCount++;
      return json({
        access_token: `at-${tokenCount}`,
        refresh_token: `rt-${tokenCount}`,
        expires_in: 600,
      });
    }
    if (url.endsWith('/oauth/revoke')) return json({}, 204);
    if (url.endsWith('/sessions')) return json([{ identifier: 'sess-1' }]);
    if (url.endsWith('/validate')) {
      return json({}, 201, {
        'x-once-authentication-info': JSON.stringify({
          id: 'ch-1',
          typ: opts.tanType ?? 'P_TAN_PUSH',
        }),
      });
    }
    if (url.endsWith('/sessions/sess-1')) return json({});
    if (url.includes('/balances'))
      return json({
        values: [
          {
            accountId: 'acc',
            account: { accountType: { key: 'CA' } },
            balance: { value: '250.10', unit: 'EUR' },
          },
        ],
      });
    if (url.includes('/transactions')) {
      return json({
        values: [
          {
            reference: 'r1',
            bookingDate: '2026-11-30',
            amount: { value: '-12.50', unit: 'EUR' },
            creditor: { holderName: 'Shop' },
            remittanceInfo: 'x',
          },
        ],
        paging: { matches: 1 },
      });
    }
    return json({}, 404);
  };
  return { fetch, calls };
}

function setup(bank = fakeBank(), start = 1_000_000) {
  const entries = new Map<string, string>();
  const secrets = createKeystoreSecrets(fakePlugin(entries));
  let time = start;
  const now = () => time;
  const client = createComdirectClient({
    fetch: bank.fetch,
    readCredentials: async () => (await secrets.readCredentials())!,
    now,
  });
  const bridge = createPhoneComdirect({ secrets, client, now });
  return { bridge, entries, bank, advance: (ms: number) => (time += ms) };
}

const credentials = { clientId: 'cid', clientSecret: 'csecret' };
const login = { username: '123', password: '4567' };
const state = async (b: ReturnType<typeof setup>['bridge']) => {
  const r = await b.status();
  return r.ok ? r.status.state : r.code;
};

describe('createPhoneComdirect', () => {
  it('starts without credentials and needs no master password', async () => {
    const { bridge } = setup();
    expect(bridge.usesMasterPassword).toBe(false);
    expect(await state(bridge)).toBe('no-credentials');
    expect(await bridge.saveCredentials(credentials, '')).toEqual({
      ok: true,
      status: { state: 'signed-out', hasStoredLogin: false },
    });
  });

  it('rejects empty client credentials', async () => {
    const { bridge } = setup();
    const r = await bridge.saveCredentials({ clientId: ' ', clientSecret: 'x' }, '');
    expect(r).toMatchObject({ ok: false, code: 'INVALID_CREDENTIALS' });
  });

  it('logs in with a push TAN approved in another app and stores the tokens in the keystore', async () => {
    const { bridge, entries, bank } = setup();
    await bridge.saveCredentials(credentials, '');
    const started = await bridge.startLogin(login);
    expect(started).toMatchObject({
      ok: true,
      status: { state: 'awaiting-tan', challenge: { type: 'push' } },
    });
    // The user switches to the TAN app and back: the pending login is still there.
    expect(await state(bridge)).toBe('awaiting-tan');
    const done = await bridge.confirmTan('');
    expect(done).toMatchObject({ ok: true, status: { state: 'active' } });
    const patch = bank.calls.find((c) => c.method === 'PATCH')!;
    expect(patch.headers['x-once-authentication']).toBeUndefined();
    expect([...entries.keys()].sort()).toEqual([
      'comdirect.credentials',
      'comdirect.token.session',
    ]);
    // Neither PIN nor Zugangsnummer is stored.
    expect(JSON.stringify([...entries.values()])).not.toContain('4567');
  });

  it('sends a typed TAN for SMS challenges', async () => {
    const { bridge, bank } = setup(fakeBank({ tanType: 'M_TAN' }));
    await bridge.saveCredentials(credentials, '');
    await bridge.startLogin(login);
    await bridge.confirmTan(' 123456 ');
    expect(bank.calls.find((c) => c.method === 'PATCH')!.headers['x-once-authentication']).toBe(
      '123456',
    );
  });

  it('refreshes an expiring access token and keeps the session', async () => {
    const { bridge, bank, advance } = setup();
    await bridge.saveCredentials(credentials, '');
    await bridge.startLogin(login);
    await bridge.confirmTan('');
    advance(580_000); // inside the 30 s skew of the 600 s token
    const r = await bridge.fetchTransactions(30);
    expect(r).toMatchObject({
      ok: true,
      rows: [{ reference: 'r1', amountCents: -1250 }],
      balanceCents: 25010,
    });
    const grants = bank.calls
      .filter((c) => c.url.endsWith('/oauth/token'))
      .map((c) => new URLSearchParams(c.body).get('grant_type'));
    expect(grants).toEqual(['password', 'cd_secondary', 'refresh_token']);
  });

  it('expires the session when the refresh is refused, but not when the bank is down', async () => {
    const refused = setup(fakeBank({ refreshStatus: 400 }));
    await refused.bridge.saveCredentials(credentials, '');
    await refused.bridge.startLogin(login);
    await refused.bridge.confirmTan('');
    refused.advance(600_000);
    expect(await refused.bridge.fetchTransactions(30)).toMatchObject({
      ok: false,
      code: 'SESSION_EXPIRED',
    });
    expect(await state(refused.bridge)).toBe('expired');

    const down = setup(fakeBank({ refreshStatus: 503 }));
    await down.bridge.saveCredentials(credentials, '');
    await down.bridge.startLogin(login);
    await down.bridge.confirmTan('');
    down.advance(600_000);
    expect(await down.bridge.fetchTransactions(30)).toMatchObject({
      ok: false,
      code: 'REFRESH_UNAVAILABLE',
    });
    expect(await state(down.bridge)).toBe('active');
  });

  it('does not count an unreachable bank as a failed attempt', async () => {
    const { bridge } = setup(fakeBank({ offline: true }));
    await bridge.saveCredentials(credentials, '');
    for (let i = 0; i < 6; i++) {
      expect(await bridge.startLogin(login)).toMatchObject({ ok: false, code: 'BANK_UNREACHABLE' });
    }
  });

  it('blocks sign-in after two rejected TANs and spaces out starts', async () => {
    const bank = fakeBank();
    const inner = bank.fetch;
    const { bridge, advance } = setup({
      calls: bank.calls,
      fetch: async (url, init) =>
        url.endsWith('/sessions/sess-1')
          ? { ok: false, status: 400, headers: { get: () => null }, json: async () => ({}) }
          : inner(url, init),
    });
    await bridge.saveCredentials(credentials, '');
    await bridge.startLogin(login);
    expect(await bridge.startLogin(login)).toMatchObject({ ok: false, code: 'LOGIN_TOO_SOON' });
    expect(await bridge.confirmTan('')).toMatchObject({ ok: false, code: 'TAN_FAILED' });
    advance(31_000);
    await bridge.startLogin(login);
    expect(await bridge.confirmTan('')).toMatchObject({ ok: false, code: 'TAN_FAILED' });
    advance(31_000);
    expect(await bridge.startLogin(login)).toMatchObject({ ok: false, code: 'LOGIN_BLOCKED' });
  });

  it('revokes at the bank and removes every secret on clear', async () => {
    const { bridge, entries, bank } = setup();
    await bridge.saveCredentials(credentials, '');
    await bridge.startLogin(login);
    await bridge.confirmTan('');
    expect(await bridge.clear()).toEqual({ ok: true, status: { state: 'no-credentials' } });
    expect(bank.calls.some((c) => c.url.endsWith('/oauth/revoke'))).toBe(true);
    expect(entries.size).toBe(0);
  });

  it('fails without a session and validates the window', async () => {
    const { bridge } = setup();
    await bridge.saveCredentials(credentials, '');
    expect(await bridge.fetchTransactions(30)).toMatchObject({ ok: false, code: 'SIGNED_OUT' });
    expect(await bridge.fetchTransactions(0)).toMatchObject({ ok: false, code: 'INVALID_WINDOW' });
  });

  describe('stored login', () => {
    it('stores nothing unless asked, and stores the login once the bank accepted it', async () => {
      const { bridge, entries } = setup();
      await bridge.saveCredentials(credentials, '');
      await bridge.startLogin(login);
      expect(entries.has('comdirect.login')).toBe(false);
      bridge.cancelLogin();
      const second = setup();
      await second.bridge.saveCredentials(credentials, '');
      const started = await second.bridge.startLogin({ ...login, remember: true });
      expect(JSON.parse(second.entries.get('comdirect.login')!)).toEqual(login);
      expect(started).toMatchObject({ ok: true, status: { hasStoredLogin: true } });
      expect(JSON.stringify(started)).not.toContain(login.password);
    });

    it('reconnects from the stored login and forgets it on request', async () => {
      const { bridge, entries, advance } = setup();
      await bridge.saveCredentials(credentials, '');
      await bridge.startLogin({ ...login, remember: true });
      await bridge.cancelLogin();
      advance(60_000);
      expect(await bridge.reconnect!()).toMatchObject({
        ok: true,
        status: { state: 'awaiting-tan' },
      });
      expect(await bridge.forgetLogin!()).toMatchObject({
        ok: true,
        status: { hasStoredLogin: false },
      });
      expect(entries.has('comdirect.login')).toBe(false);
      expect(await bridge.reconnect!()).toMatchObject({ ok: false, code: 'NO_STORED_LOGIN' });
    });

    it('removes the stored login with everything else on clear', async () => {
      const { bridge, entries } = setup();
      await bridge.saveCredentials(credentials, '');
      await bridge.startLogin({ ...login, remember: true });
      await bridge.clear();
      expect(entries.size).toBe(0);
    });
  });
});

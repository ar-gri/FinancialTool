import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createComdirectSession } = createRequire(import.meta.url)('./comdirect-session.js');

const CREDENTIALS = { clientId: 'id', clientSecret: 'secret' };
const LOGIN = { username: 'user', password: 'pw' };
const MASTER = 'a long master password';

/** Stand-in for the vault-backed secret store: locked until initVault or unlock. */
function memorySecrets(available = true) {
  const map = new Map();
  const state = { vault: false, unlocked: false };
  const locked = () => Object.assign(new Error('locked'), { code: 'LOCKED' });
  return {
    map,
    state,
    available: () => available,
    hasVault: async () => state.vault,
    isUnlocked: () => state.unlocked,
    initVault: async (password) => {
      if (typeof password !== 'string' || password.length < 12) {
        throw Object.assign(new Error('weak'), { code: 'WEAK_PASSWORD' });
      }
      state.vault = true;
      state.unlocked = true;
    },
    unlock: async (password) => {
      if (password !== MASTER) throw Object.assign(new Error('wrong'), { code: 'WRONG_PASSWORD' });
      state.unlocked = true;
    },
    lock: () => void (state.unlocked = false),
    destroy: async () => {
      map.clear();
      state.vault = false;
      state.unlocked = false;
    },
    get: async (k) => {
      if (!state.unlocked) throw locked();
      return map.get(k) ?? null;
    },
    set: async (k, v) => {
      if (!state.unlocked) throw locked();
      map.set(k, v);
    },
    remove: async (k) => void map.delete(k),
  };
}

let time;
let secrets;
let client;
let session;
beforeEach(() => {
  time = 1_000_000;
  secrets = memorySecrets();
  client = {
    startLogin: vi.fn(async () => ({
      pending: { id: 'p1' },
      challenge: { type: 'push', hint: 'Open the app' },
    })),
    completeLogin: vi.fn(async () => ({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: time + 600_000,
      sessionExpiresAt: time + 3_600_000,
    })),
    refresh: vi.fn(async () => ({
      accessToken: 'access-2',
      refreshToken: 'refresh-2',
      expiresAt: time + 600_000,
      sessionExpiresAt: time + 3_600_000,
    })),
    revoke: vi.fn(async () => {}),
  };
  session = createComdirectSession({ secrets, client, now: () => time });
});

const tokens = (t) => ({
  accessToken: 'access-late',
  refreshToken: 'refresh-late',
  expiresAt: t + 600_000,
  sessionExpiresAt: t + 3_600_000,
});

async function signIn() {
  await session.saveCredentials(CREDENTIALS, MASTER);
  await session.startLogin(LOGIN);
  await session.confirmTan('123456');
}

describe('comdirect session', () => {
  it('walks through the states of a login', async () => {
    expect((await session.status()).state).toBe('no-credentials');
    expect((await session.saveCredentials(CREDENTIALS, MASTER)).state).toBe('signed-out');
    const waiting = await session.startLogin(LOGIN);
    expect(waiting).toEqual({
      state: 'awaiting-tan',
      challenge: { type: 'push', hint: 'Open the app' },
      hasStoredLogin: false,
    });
    expect((await session.confirmTan('123456')).state).toBe('active');
    expect(client.completeLogin).toHaveBeenCalledWith({ id: 'p1' }, '123456');
  });

  it('ends the session 30 days after the TAN, however often it was refreshed', async () => {
    const day = 86_400_000;
    const bare = (extra) => ({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: time + 600_000,
      ...extra,
    });
    client.completeLogin.mockImplementation(async () => bare());
    client.refresh.mockImplementation(async () => bare());
    await signIn();
    const end = time + 30 * day;
    expect(await session.status()).toEqual({
      state: 'active',
      sessionExpiresAt: end,
      hasStoredLogin: false,
    });
    for (let i = 0; i < 29; i++) {
      time += day;
      await session.getAccessToken();
    }
    expect(await session.status()).toEqual({
      state: 'active',
      sessionExpiresAt: end,
      hasStoredLogin: false,
    });
    time = end;
    await expect(session.getAccessToken()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    expect((await session.status()).state).toBe('expired');
  });

  it('never stores Zugangsnummer or PIN, only passes them to the client', async () => {
    await signIn();
    expect(client.startLogin).toHaveBeenCalledWith({
      clientId: 'id',
      clientSecret: 'secret',
      username: 'user',
      password: 'pw',
    });
    const stored = JSON.stringify([...secrets.map.values()]);
    expect(stored).not.toContain('user');
    expect(stored).not.toContain('"pw"');
    expect(JSON.parse(secrets.map.get('comdirect.credentials'))).toEqual(CREDENTIALS);
  });

  it('asks for Zugangsnummer and PIN at every sign-in', async () => {
    await session.saveCredentials(CREDENTIALS, MASTER);
    for (const login of [undefined, {}, { username: 'u' }, { username: ' ', password: 'p' }]) {
      await expect(session.startLogin(login)).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
      });
    }
    expect(client.startLogin).not.toHaveBeenCalled();
  });

  it('creates the vault with the first save and rejects a weak master password', async () => {
    await expect(session.saveCredentials(CREDENTIALS, 'short')).rejects.toMatchObject({
      code: 'WEAK_PASSWORD',
    });
    expect((await session.status()).state).toBe('no-credentials');
    expect(secrets.map.size).toBe(0);
    expect((await session.saveCredentials(CREDENTIALS, MASTER)).state).toBe('signed-out');
  });

  it('is locked after a restart and shows no secrets until the password is entered', async () => {
    await signIn();
    secrets.state.unlocked = false;
    expect(await session.status()).toEqual({ state: 'locked' });
    await expect(session.getAccessToken()).rejects.toMatchObject({ code: 'LOCKED' });
    await expect(session.startLogin(LOGIN)).rejects.toMatchObject({ code: 'LOCKED' });
    await expect(session.saveCredentials(CREDENTIALS, MASTER)).rejects.toMatchObject({
      code: 'LOCKED',
    });
    expect(client.refresh).not.toHaveBeenCalled();
  });

  it('unlocks with the right password and keeps the session', async () => {
    await signIn();
    secrets.state.unlocked = false;
    await expect(session.unlock('not the password')).rejects.toMatchObject({
      code: 'WRONG_PASSWORD',
    });
    expect((await session.status()).state).toBe('locked');
    time += 1_000;
    expect((await session.unlock(MASTER)).state).toBe('active');
    expect(await session.getAccessToken()).toBe('access-1');
  });

  it('adds a growing wait after each wrong master password', async () => {
    await signIn();
    secrets.lock();
    await expect(session.unlock('wrong one')).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
    // The correct password is refused too while the wait runs, so guessing gains nothing.
    await expect(session.unlock(MASTER)).rejects.toMatchObject({ code: 'UNLOCK_TOO_SOON' });
    time += 1_000;
    await expect(session.unlock('wrong two')).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
    time += 1_000;
    await expect(session.unlock(MASTER)).rejects.toMatchObject({ code: 'UNLOCK_TOO_SOON' });
    time += 1_000;
    await expect(session.reconnect(MASTER)).rejects.toMatchObject({ code: 'NO_STORED_LOGIN' });
  });

  it('caps the wait at five minutes and resets after a correct password', async () => {
    await signIn();
    secrets.lock();
    for (let i = 0; i < 12; i += 1) {
      time += 600_000;
      await expect(session.unlock('wrong')).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
    }
    time += 299_000;
    await expect(session.unlock(MASTER)).rejects.toMatchObject({ code: 'UNLOCK_TOO_SOON' });
    time += 1_000;
    expect((await session.unlock(MASTER)).state).not.toBe('locked');
    secrets.lock();
    await expect(session.unlock('wrong')).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
    time += 1_000;
    expect((await session.unlock(MASTER)).state).not.toBe('locked');
  });

  it('throttles a burst of concurrent attempts', async () => {
    await signIn();
    secrets.lock();
    const results = await Promise.allSettled([
      session.unlock('wrong 1'),
      session.unlock('wrong 2'),
      session.unlock(MASTER),
    ]);
    expect(results.map((r) => r.reason?.code)).toEqual([
      'WRONG_PASSWORD',
      'UNLOCK_TOO_SOON',
      'UNLOCK_TOO_SOON',
    ]);
  });

  it('throttles reconnect with the same counter', async () => {
    await signIn();
    await expect(session.reconnect('wrong')).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
    await expect(session.unlock(MASTER)).rejects.toMatchObject({ code: 'UNLOCK_TOO_SOON' });
  });

  it('does not unlock when nothing is stored', async () => {
    await expect(session.unlock(MASTER)).rejects.toMatchObject({ code: 'NO_CREDENTIALS' });
  });

  it('hides unexpected unlock failures behind a fixed message', async () => {
    await signIn();
    secrets.state.unlocked = false;
    secrets.unlock = async () => {
      throw new Error('keychain says token abc');
    };
    const error = await session.unlock(MASTER).catch((e) => e);
    expect(error).toMatchObject({ code: 'UNLOCK_FAILED' });
    expect(error.message).not.toContain('abc');
  });

  it('removes the vault on clear so the next login sets a new password', async () => {
    await signIn();
    await session.clear();
    expect(secrets.state.vault).toBe(false);
    expect((await session.status()).state).toBe('no-credentials');
  });

  describe('lockout protection', () => {
    async function start() {
      await session.startLogin(LOGIN);
      session.cancelLogin();
    }
    const reject = () => client.startLogin.mockRejectedValueOnce(new Error('bad pin'));
    const offline = () =>
      client.startLogin.mockRejectedValueOnce(Object.assign(new Error('off'), { transient: true }));

    it('makes the caller wait 30 seconds between login starts', async () => {
      await session.saveCredentials(CREDENTIALS, MASTER);
      await start();
      time += 29_000;
      await expect(session.startLogin(LOGIN)).rejects.toMatchObject({ code: 'LOGIN_TOO_SOON' });
      expect(client.startLogin).toHaveBeenCalledTimes(1);
      time += 1_000;
      await start();
      expect(client.startLogin).toHaveBeenCalledTimes(2);
    });

    it('blocks the fifth challenge without a success, however long ago the others were', async () => {
      await session.saveCredentials(CREDENTIALS, MASTER);
      for (let i = 0; i < 4; i++) {
        await start();
        time += 3_600_000;
      }
      await expect(session.startLogin(LOGIN)).rejects.toMatchObject({ code: 'LOGIN_BLOCKED' });
      expect(client.startLogin).toHaveBeenCalledTimes(4);
    });

    it('blocks the third attempt after two rejected entries, so the bank never sees a third', async () => {
      await session.saveCredentials(CREDENTIALS, MASTER);
      reject();
      await session.startLogin(LOGIN).catch(() => {});
      time += 30_000;
      reject();
      await session.startLogin(LOGIN).catch(() => {});
      time += 30_000;
      await expect(session.startLogin(LOGIN)).rejects.toMatchObject({ code: 'LOGIN_BLOCKED' });
      expect(client.startLogin).toHaveBeenCalledTimes(2);
    });

    it('counts a wrong TAN together with a rejected PIN', async () => {
      await session.saveCredentials(CREDENTIALS, MASTER);
      reject();
      await session.startLogin(LOGIN).catch(() => {});
      time += 30_000;
      await session.startLogin(LOGIN);
      client.completeLogin.mockRejectedValueOnce(new Error('bad tan'));
      await session.confirmTan('000000').catch(() => {});
      time += 30_000;
      await expect(session.startLogin(LOGIN)).rejects.toMatchObject({ code: 'LOGIN_BLOCKED' });
    });

    it('lets the user cancel and retry without counting that as a failure', async () => {
      await session.saveCredentials(CREDENTIALS, MASTER);
      await start();
      time += 30_000;
      await start();
      time += 30_000;
      await start();
      time += 30_000;
      await session.startLogin(LOGIN);
      expect(client.startLogin).toHaveBeenCalledTimes(4);
    });

    it('starts counting again after a successful TAN', async () => {
      await session.saveCredentials(CREDENTIALS, MASTER);
      reject();
      await session.startLogin(LOGIN).catch(() => {});
      time += 30_000;
      await session.startLogin(LOGIN);
      await session.confirmTan('123456');
      reject();
      await session.startLogin(LOGIN).catch(() => {});
      time += 30_000;
      reject();
      await session.startLogin(LOGIN).catch(() => {});
      expect(client.startLogin).toHaveBeenCalledTimes(4);
    });

    it('does not count attempts that never reached the bank', async () => {
      await session.saveCredentials(CREDENTIALS, MASTER);
      for (let i = 0; i < 6; i++) {
        offline();
        await expect(session.startLogin(LOGIN)).rejects.toMatchObject({ code: 'BANK_UNREACHABLE' });
      }
      await session.startLogin(LOGIN);
      client.completeLogin.mockRejectedValueOnce(
        Object.assign(new Error('off'), { transient: true }),
      );
      await expect(session.confirmTan('1')).rejects.toMatchObject({ code: 'BANK_UNREACHABLE' });
      time += 30_000;
      await session.startLogin(LOGIN);
      expect(client.startLogin).toHaveBeenCalledTimes(8);
    });

    it('does not let two concurrent starts both reach the bank', async () => {
      await session.saveCredentials(CREDENTIALS, MASTER);
      const results = await Promise.allSettled([
        session.startLogin(LOGIN),
        session.startLogin(LOGIN),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(client.startLogin).toHaveBeenCalledTimes(1);
    });

    it('is not reset by saving the credentials again, only by a new vault', async () => {
      await session.saveCredentials(CREDENTIALS, MASTER);
      reject();
      await session.startLogin(LOGIN).catch(() => {});
      time += 30_000;
      reject();
      await session.startLogin(LOGIN).catch(() => {});
      await session.saveCredentials(CREDENTIALS, MASTER);
      await session.saveCredentials({ ...CREDENTIALS, clientId: 'other' }, MASTER);
      time += 30_000;
      await expect(session.startLogin(LOGIN)).rejects.toMatchObject({ code: 'LOGIN_BLOCKED' });
      await session.clear();
      await session.saveCredentials(CREDENTIALS, MASTER);
      await session.startLogin(LOGIN);
      expect(client.startLogin).toHaveBeenCalledTimes(3);
    });

    it('resets after a restart', async () => {
      await session.saveCredentials(CREDENTIALS, MASTER);
      reject();
      await session.startLogin(LOGIN).catch(() => {});
      time += 30_000;
      reject();
      await session.startLogin(LOGIN).catch(() => {});
      const restarted = createComdirectSession({ secrets, client, now: () => time });
      await restarted.startLogin(LOGIN);
      expect(client.startLogin).toHaveBeenCalledTimes(3);
    });

    it('does not count input errors or a locked vault as attempts', async () => {
      await session.saveCredentials(CREDENTIALS, MASTER);
      for (let i = 0; i < 5; i++) {
        await session.startLogin({ username: '', password: '' }).catch(() => {});
      }
      secrets.state.unlocked = false;
      await session.startLogin(LOGIN).catch(() => {});
      secrets.state.unlocked = true;
      await start();
      expect(client.startLogin).toHaveBeenCalledTimes(1);
    });
  });

  it('reports an unavailable keychain', async () => {
    session = createComdirectSession({ secrets: memorySecrets(false), client, now: () => time });
    expect((await session.status()).state).toBe('keychain-unavailable');
  });

  it('stores credentials and tokens only in the secret store', async () => {
    await signIn();
    expect([...secrets.map.keys()].sort()).toEqual(['comdirect.credentials', 'comdirect.tokens']);
  });

  it('never puts secrets into the status', async () => {
    await signIn();
    const text = JSON.stringify(await session.status());
    for (const secret of ['secret', 'pw', 'access-1', 'refresh-1'])
      expect(text).not.toContain(secret);
  });

  it('rejects incomplete credentials', async () => {
    await expect(
      session.saveCredentials({ ...CREDENTIALS, clientSecret: ' ' }, MASTER),
    ).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
  });

  it('drops the pending login after a wrong TAN instead of retrying', async () => {
    await session.saveCredentials(CREDENTIALS, MASTER);
    await session.startLogin(LOGIN);
    client.completeLogin.mockRejectedValueOnce(new Error('TAN 123456 wrong for access-x'));
    const error = await session.confirmTan('123456').catch((e) => e);
    expect(error.code).toBe('TAN_FAILED');
    expect(error.message).not.toContain('123456');
    expect((await session.status()).state).toBe('signed-out');
    await expect(session.confirmTan('123456')).rejects.toMatchObject({ code: 'NO_PENDING_LOGIN' });
    expect(client.completeLogin).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending login', async () => {
    await session.saveCredentials(CREDENTIALS, MASTER);
    await session.startLogin(LOGIN);
    expect((await session.cancelLogin()).state).toBe('signed-out');
  });

  it('returns the stored access token while it is valid', async () => {
    await signIn();
    expect(await session.getAccessToken()).toBe('access-1');
    expect(client.refresh).not.toHaveBeenCalled();
  });

  it('refreshes once when the access token ran out, even for concurrent callers', async () => {
    await signIn();
    time += 600_000;
    const tokens = await Promise.all([session.getAccessToken(), session.getAccessToken()]);
    expect(tokens).toEqual(['access-2', 'access-2']);
    expect(client.refresh).toHaveBeenCalledTimes(1);
  });

  it('expires the session when the refresh is rejected and does not call the client again', async () => {
    await signIn();
    time += 600_000;
    client.refresh.mockRejectedValue(new Error('invalid_grant refresh-1'));
    await expect(session.getAccessToken()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    await expect(session.getAccessToken()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    expect(client.refresh).toHaveBeenCalledTimes(1);
    expect((await session.status()).state).toBe('expired');
    expect(secrets.map.has('comdirect.tokens')).toBe(false);
  });

  it('keeps the tokens and the session when the bank cannot be reached for a refresh', async () => {
    await signIn();
    time += 600_000;
    client.refresh.mockRejectedValueOnce(Object.assign(new Error('offline'), { transient: true }));
    await expect(session.getAccessToken()).rejects.toMatchObject({ code: 'REFRESH_UNAVAILABLE' });
    expect((await session.status()).state).toBe('active');
    expect(secrets.map.has('comdirect.tokens')).toBe(true);
    expect(await session.getAccessToken()).toBe('access-2');
  });

  it('expire() drops the tokens and marks the session expired', async () => {
    await signIn();
    await session.expire();
    expect((await session.status()).state).toBe('expired');
    expect(secrets.map.has('comdirect.tokens')).toBe(false);
    await expect(session.getAccessToken()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
  });

  it('expires without calling the client once the session lifetime passed', async () => {
    await signIn();
    time += 3_600_000;
    await expect(session.getAccessToken()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    expect(client.refresh).not.toHaveBeenCalled();
  });

  it('never starts a login by itself', async () => {
    await session.saveCredentials(CREDENTIALS, MASTER);
    await expect(session.getAccessToken()).rejects.toMatchObject({ code: 'SIGNED_OUT' });
    expect(client.startLogin).not.toHaveBeenCalled();
  });

  it('leaves the expired state after a new login', async () => {
    await signIn();
    time += 3_600_000;
    await expect(session.getAccessToken()).rejects.toBeDefined();
    await session.startLogin(LOGIN);
    expect((await session.confirmTan('1')).state).toBe('active');
  });

  it('revokes the tokens at the bank before removing the login', async () => {
    await signIn();
    await session.clear();
    expect(client.revoke).toHaveBeenCalledTimes(1);
    expect(client.revoke.mock.calls[0][0]).toMatchObject({ accessToken: 'access-1' });
    expect(client.refresh).not.toHaveBeenCalled();
  });

  it('refreshes an expired access token before revoking it', async () => {
    await signIn();
    time += 600_000;
    await session.clear();
    expect(client.refresh).toHaveBeenCalledTimes(1);
    expect(client.revoke.mock.calls[0][0]).toMatchObject({ accessToken: 'access-2' });
  });

  it('removes the login even when the revoke fails or nothing is signed in', async () => {
    await signIn();
    client.revoke.mockRejectedValueOnce(new Error('offline'));
    expect((await session.clear()).state).toBe('no-credentials');
    expect(secrets.map.size).toBe(0);
    await session.saveCredentials(CREDENTIALS, MASTER);
    await session.clear();
    expect(client.revoke).toHaveBeenCalledTimes(1);
  });

  it('removes everything on clear', async () => {
    await signIn();
    expect((await session.clear()).state).toBe('no-credentials');
    expect(secrets.map.size).toBe(0);
  });

  it('discards a login that finishes after the login was removed', async () => {
    await session.saveCredentials(CREDENTIALS, MASTER);
    await session.startLogin(LOGIN);
    let finish;
    client.completeLogin.mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve(tokens(time)))),
    );
    const confirming = session.confirmTan('1');
    await Promise.resolve();
    await session.clear();
    finish();
    await confirming;
    expect(secrets.map.size).toBe(0);
    expect((await session.status()).state).toBe('no-credentials');
  });

  it('does not store tokens of a refresh that finishes after the credentials changed', async () => {
    await signIn();
    time += 600_000;
    let finish;
    client.refresh.mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve(tokens(time)))),
    );
    const token = session.getAccessToken().catch((e) => e);
    await new Promise((r) => setTimeout(r));
    await session.saveCredentials({ ...CREDENTIALS, clientId: 'other' });
    finish();
    expect((await token).code).toBe('SESSION_EXPIRED');
    expect(secrets.map.has('comdirect.tokens')).toBe(false);
  });

  it('keeps the session when the refresh worked but the keychain write failed', async () => {
    await signIn();
    time += 600_000;
    secrets.set = async () => {
      throw new Error('keychain locked');
    };
    await expect(session.getAccessToken()).rejects.toThrow('keychain locked');
    expect(secrets.map.has('comdirect.tokens')).toBe(true);
    expect((await session.status()).state).toBe('active');
  });

  it('rejects tokens without an expiry', async () => {
    await session.saveCredentials(CREDENTIALS, MASTER);
    await session.startLogin(LOGIN);
    client.completeLogin.mockResolvedValueOnce({ accessToken: 'a' });
    await expect(session.confirmTan('1')).rejects.toMatchObject({ code: 'TAN_FAILED' });
    expect(secrets.map.has('comdirect.tokens')).toBe(false);
  });

  it('ignores a login start that finishes after the account changed', async () => {
    await session.saveCredentials(CREDENTIALS, MASTER);
    let finish;
    client.startLogin.mockImplementationOnce(
      () =>
        new Promise(
          (resolve) => (finish = () => resolve({ pending: { id: 'old' }, challenge: {} })),
        ),
    );
    const starting = session.startLogin(LOGIN);
    await new Promise((r) => setTimeout(r));
    await session.clear();
    await session.saveCredentials({ ...CREDENTIALS, clientId: 'other' }, MASTER);
    finish();
    expect((await starting).state).toBe('signed-out');
    await expect(session.confirmTan('1')).rejects.toMatchObject({ code: 'NO_PENDING_LOGIN' });
  });

  it('ignores a login start whose credentials were read before the account changed', async () => {
    await session.saveCredentials(CREDENTIALS, MASTER);
    let release;
    const realGet = secrets.get;
    secrets.get = async (key) => {
      const value = await realGet(key);
      await new Promise((resolve) => (release = resolve));
      return value;
    };
    const starting = session.startLogin(LOGIN);
    await new Promise((r) => setTimeout(r));
    secrets.get = realGet;
    await session.clear();
    release();
    expect((await starting).state).toBe('no-credentials');
    await expect(session.confirmTan('1')).rejects.toMatchObject({ code: 'NO_PENDING_LOGIN' });
  });

  it('does not refresh the tokens of an account that was removed during the token read', async () => {
    await signIn();
    time += 600_000;
    let release;
    const realGet = secrets.get;
    secrets.get = async (key) => {
      const value = await realGet(key);
      await new Promise((resolve) => (release = resolve));
      return value;
    };
    const token = session.getAccessToken().catch((e) => e);
    await new Promise((r) => setTimeout(r));
    secrets.get = realGet;
    await session.clear();
    release();
    expect((await token).code).toBe('SIGNED_OUT');
    // Only clear() refreshed, to revoke the expired token; the interrupted getAccessToken did not.
    expect(client.refresh).toHaveBeenCalledTimes(1);
    expect(secrets.map.size).toBe(0);
  });

  describe('stored login', () => {
    const STORED_KEY = 'comdirect.login';

    beforeEach(async () => {
      await session.saveCredentials(CREDENTIALS, MASTER);
    });

    it('stores nothing unless the user asks for it', async () => {
      const status = await session.startLogin(LOGIN);
      expect(secrets.map.has(STORED_KEY)).toBe(false);
      expect(status.hasStoredLogin).toBe(false);
    });

    it('stores the login once the bank accepted it and reports only a flag', async () => {
      const status = await session.startLogin({ ...LOGIN, remember: true });
      expect(JSON.parse(secrets.map.get(STORED_KEY))).toEqual(LOGIN);
      expect(status.hasStoredLogin).toBe(true);
      expect(JSON.stringify(status)).not.toContain(LOGIN.password);
    });

    it('does not store a login the bank rejected', async () => {
      client.startLogin.mockRejectedValueOnce(new Error('rejected'));
      await expect(session.startLogin({ ...LOGIN, remember: true })).rejects.toMatchObject({
        code: 'LOGIN_FAILED',
      });
      expect(secrets.map.has(STORED_KEY)).toBe(false);
    });

    it('drops the stored login when a later sign-in does not ask to remember', async () => {
      await session.startLogin({ ...LOGIN, remember: true });
      session.cancelLogin();
      time += 60_000;
      const status = await session.startLogin(LOGIN);
      expect(secrets.map.has(STORED_KEY)).toBe(false);
      expect(status.hasStoredLogin).toBe(false);
    });

    it('forgets the login on request, also while a session is active', async () => {
      await session.startLogin({ ...LOGIN, remember: true });
      await session.confirmTan('123456');
      const status = await session.forgetLogin();
      expect(secrets.map.has(STORED_KEY)).toBe(false);
      expect(status).toMatchObject({ state: 'active', hasStoredLogin: false });
    });

    it('forgets the login also while the vault is locked', async () => {
      await session.startLogin({ ...LOGIN, remember: true });
      secrets.lock();
      await session.forgetLogin();
      expect(secrets.map.has(STORED_KEY)).toBe(false);
    });

    it('removes the stored login with everything else on clear', async () => {
      await session.startLogin({ ...LOGIN, remember: true });
      await session.clear();
      expect(secrets.map.has(STORED_KEY)).toBe(false);
    });

    describe('reconnect', () => {
      beforeEach(async () => {
        await session.startLogin({ ...LOGIN, remember: true });
        session.cancelLogin();
        time += 60_000;
      });

      it('starts the TAN login from the stored login after the master password', async () => {
        const status = await session.reconnect(MASTER);
        expect(client.startLogin).toHaveBeenLastCalledWith({ ...CREDENTIALS, ...LOGIN });
        expect(status.state).toBe('awaiting-tan');
      });

      it('rejects a wrong master password without calling the bank', async () => {
        client.startLogin.mockClear();
        await expect(session.reconnect('not the master password')).rejects.toMatchObject({
          code: 'WRONG_PASSWORD',
        });
        expect(client.startLogin).not.toHaveBeenCalled();
      });

      it('unlocks a locked vault with the same password', async () => {
        secrets.lock();
        const status = await session.reconnect(MASTER);
        expect(status.state).toBe('awaiting-tan');
      });

      it('fails clearly without a stored login', async () => {
        await session.forgetLogin();
        await expect(session.reconnect(MASTER)).rejects.toMatchObject({ code: 'NO_STORED_LOGIN' });
      });

      it('counts a rejected stored login against the guard and keeps it stored', async () => {
        client.startLogin.mockRejectedValue(new Error('rejected'));
        await expect(session.reconnect(MASTER)).rejects.toMatchObject({
          code: 'STORED_LOGIN_REJECTED',
        });
        time += 60_000;
        await expect(session.reconnect(MASTER)).rejects.toMatchObject({
          code: 'STORED_LOGIN_REJECTED',
        });
        time += 60_000;
        await expect(session.reconnect(MASTER)).rejects.toMatchObject({ code: 'LOGIN_BLOCKED' });
        expect(secrets.map.has('comdirect.login')).toBe(true);
      });

      it('never puts the PIN into an error message', async () => {
        client.startLogin.mockRejectedValue(new Error('rejected'));
        const err = await session.reconnect(MASTER).catch((e) => e);
        expect(JSON.stringify([err.message, err.code])).not.toContain(LOGIN.password);
      });
    });
  });
});

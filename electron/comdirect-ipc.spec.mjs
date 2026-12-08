import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { registerComdirectIpc } = require('./comdirect-ipc.js');
const { ComdirectError } = require('./comdirect-session.js');

function setup(session, sync, isTrustedSender = () => true, hooks = {}) {
  const handlers = new Map();
  registerComdirectIpc(
    { handle: (channel, fn) => handlers.set(channel, fn) },
    session,
    sync,
    isTrustedSender,
    hooks,
  );
  return (channel, ...args) => handlers.get(channel)({}, ...args);
}

describe('comdirect ipc', () => {
  it('wraps a status in ok', async () => {
    const call = setup({ status: async () => ({ state: 'signed-out' }) });
    expect(await call('comdirect:status')).toEqual({ ok: true, status: { state: 'signed-out' } });
  });

  it('reports statuses and sign-in failures to the hooks', async () => {
    const hooks = { onStatus: vi.fn(), onSignInNeeded: vi.fn() };
    const call = setup(
      { status: async () => ({ state: 'active' }) },
      {
        fetchTransactions: async () => {
          throw new ComdirectError('SESSION_EXPIRED', 'expired');
        },
      },
      () => true,
      hooks,
    );
    await call('comdirect:status');
    expect(hooks.onStatus).toHaveBeenCalledWith({ state: 'active' });
    await call('comdirect:fetch', 30);
    expect(hooks.onSignInNeeded).toHaveBeenCalledTimes(1);
  });

  it('does not call onSignInNeeded for other errors', async () => {
    const hooks = { onSignInNeeded: vi.fn() };
    const call = setup(
      {
        startLogin: async () => {
          throw new ComdirectError('LOGIN_FAILED', 'no');
        },
      },
      {},
      () => true,
      hooks,
    );
    await call('comdirect:start-login');
    expect(hooks.onSignInNeeded).not.toHaveBeenCalled();
  });

  it('passes only a true boolean on as the background choice', async () => {
    const hooks = { onBackground: vi.fn() };
    const call = setup({}, {}, () => true, hooks);
    await call('comdirect:set-background', true);
    await call('comdirect:set-background', 'yes');
    expect(hooks.onBackground.mock.calls).toEqual([[true], [false]]);
  });

  it('ignores the background choice from an untrusted sender', async () => {
    const hooks = { onBackground: vi.fn() };
    const call = setup({}, {}, () => false, hooks);
    await call('comdirect:set-background', true);
    expect(hooks.onBackground).not.toHaveBeenCalled();
  });

  it('passes the arguments on', async () => {
    const call = setup({ confirmTan: async (tan) => ({ state: 'active', tan }) });
    expect((await call('comdirect:confirm-tan', '42')).status.tan).toBe('42');
  });

  it('returns the safe message of a ComdirectError', async () => {
    const call = setup({
      startLogin: async () => {
        throw new ComdirectError('LOGIN_FAILED', 'comdirect rejected the login.');
      },
    });
    expect(await call('comdirect:start-login')).toEqual({
      ok: false,
      code: 'LOGIN_FAILED',
      message: 'comdirect rejected the login.',
    });
  });

  it('hides the text of unexpected errors', async () => {
    const call = setup({
      status: async () => {
        throw new Error('token abc123 leaked');
      },
    });
    const result = await call('comdirect:status');
    expect(result).toEqual({ ok: false, code: 'UNEXPECTED', message: 'Something went wrong.' });
  });

  it('passes login details, master password and unlock password on', async () => {
    const calls = [];
    const call = setup({
      saveCredentials: async (...args) => (calls.push(['save', ...args]), { state: 'signed-out' }),
      unlock: async (...args) => (calls.push(['unlock', ...args]), { state: 'signed-out' }),
      startLogin: async (...args) => (calls.push(['login', ...args]), { state: 'awaiting-tan' }),
    });
    await call('comdirect:save-credentials', { clientId: 'i' }, 'master password!');
    await call('comdirect:unlock', 'master password!');
    await call('comdirect:start-login', { username: 'u', password: 'p' });
    expect(calls).toEqual([
      ['save', { clientId: 'i' }, 'master password!'],
      ['unlock', 'master password!'],
      ['login', { username: 'u', password: 'p' }],
    ]);
  });

  it('answers a wrong master password with its fixed message and never echoes the input', async () => {
    const call = setup({
      unlock: async (password) => {
        throw Object.assign(new ComdirectError('WRONG_PASSWORD', 'Wrong master password.'), {
          detail: password,
        });
      },
    });
    const result = await call('comdirect:unlock', 'my secret phrase');
    expect(result).toEqual({
      ok: false,
      code: 'WRONG_PASSWORD',
      message: 'Wrong master password.',
    });
    expect(JSON.stringify(result)).not.toContain('my secret phrase');
  });

  it('returns fetched rows and passes the window on', async () => {
    const rows = [{ reference: 'r1' }];
    const call = setup(
      {},
      {
        fetchTransactions: async (days) =>
          days === 30 ? { rows, balanceCents: 4200 } : { rows: [], balanceCents: null },
      },
    );
    expect(await call('comdirect:fetch', 30)).toEqual({ ok: true, rows, balanceCents: 4200 });
  });

  it('returns the code of a session error from fetch so the UI can ask for a sign-in', async () => {
    const call = setup(
      {},
      {
        fetchTransactions: async () => {
          throw new ComdirectError('SESSION_EXPIRED', 'The comdirect session expired.');
        },
      },
    );
    expect(await call('comdirect:fetch', 30)).toMatchObject({ ok: false, code: 'SESSION_EXPIRED' });
  });

  it('hides unexpected fetch errors', async () => {
    const call = setup(
      {},
      {
        fetchTransactions: async () => {
          throw new Error('Bearer abc');
        },
      },
    );
    expect(JSON.stringify(await call('comdirect:fetch', 30))).not.toContain('abc');
  });

  it('refuses every channel for an untrusted sender and runs nothing', async () => {
    const session = {
      status: vi.fn(),
      saveCredentials: vi.fn(),
      unlock: vi.fn(),
      clear: vi.fn(),
      startLogin: vi.fn(),
      confirmTan: vi.fn(),
      cancelLogin: vi.fn(),
      reconnect: vi.fn(),
      forgetLogin: vi.fn(),
    };
    const sync = { fetchTransactions: vi.fn() };
    const call = setup(session, sync, () => false);
    for (const channel of [
      'comdirect:status',
      'comdirect:save-credentials',
      'comdirect:unlock',
      'comdirect:clear',
      'comdirect:start-login',
      'comdirect:confirm-tan',
      'comdirect:cancel-login',
      'comdirect:reconnect',
      'comdirect:forget-login',
      'comdirect:fetch',
    ]) {
      expect(await call(channel, 'x')).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    }
    for (const fn of [...Object.values(session), sync.fetchTransactions]) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it('passes the master password to reconnect and keeps the stored PIN out of the reply', async () => {
    const reconnect = vi.fn(async () => ({ state: 'awaiting-tan', hasStoredLogin: true }));
    const call = setup({ reconnect, forgetLogin: async () => ({ state: 'signed-out' }) });
    const result = await call('comdirect:reconnect', 'master');
    expect(reconnect).toHaveBeenCalledWith('master');
    expect(result).toEqual({ ok: true, status: { state: 'awaiting-tan', hasStoredLogin: true } });
    expect(await call('comdirect:forget-login')).toMatchObject({ ok: true });
  });

  it('exposes no handler for tokens', () => {
    const handlers = [];
    registerComdirectIpc({ handle: (channel) => handlers.push(channel) }, {}, {}, () => true);
    expect(handlers.some((c) => /token|password|secret|pin/i.test(c))).toBe(false);
  });
});

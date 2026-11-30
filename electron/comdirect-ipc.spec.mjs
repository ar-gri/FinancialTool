import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { registerComdirectIpc } = require('./comdirect-ipc.js');
const { ComdirectError } = require('./comdirect-session.js');

function setup(session) {
  const handlers = new Map();
  registerComdirectIpc({ handle: (channel, fn) => handlers.set(channel, fn) }, session);
  return (channel, ...args) => handlers.get(channel)({}, ...args);
}

describe('comdirect ipc', () => {
  it('wraps a status in ok', async () => {
    const call = setup({ status: async () => ({ state: 'signed-out' }) });
    expect(await call('comdirect:status')).toEqual({ ok: true, status: { state: 'signed-out' } });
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

  it('exposes no handler for tokens', () => {
    const handlers = [];
    registerComdirectIpc({ handle: (channel) => handlers.push(channel) }, {});
    expect(handlers.some((c) => /token/i.test(c))).toBe(false);
  });
});

import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const { registerSyncIpc, isAllowedUrl, isLoginUrl } = createRequire(import.meta.url)(
  './sync-ipc.js',
);

function setup({ trusted = true, fetchImpl, host } = {}) {
  const handlers = new Map();
  const secrets = {
    get: vi.fn(async () => 'v'),
    set: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    clear: vi.fn(async () => {}),
  };
  const guard =
    (handler) =>
    (event, ...args) => {
      if (!trusted) throw new Error('untrusted');
      return handler(...args);
    };
  registerSyncIpc({ handle: (c, fn) => handlers.set(c, fn) }, secrets, fetchImpl, guard, host);
  return { call: (channel, ...args) => handlers.get(channel)({}, ...args), secrets };
}

describe('sync ipc', () => {
  it('passes secret calls on', async () => {
    const { call, secrets } = setup();
    expect(await call('sync:secret-get', 'clientId')).toBe('v');
    await call('sync:secret-set', 'clientId', 'x');
    expect(secrets.set).toHaveBeenCalledWith('clientId', 'x');
    await call('sync:secret-clear');
    expect(secrets.clear).toHaveBeenCalled();
  });

  it('refuses untrusted senders', () => {
    const { call, secrets } = setup({ trusted: false });
    expect(() => call('sync:secret-get', 'clientId')).toThrow('untrusted');
    expect(secrets.get).not.toHaveBeenCalled();
  });

  it('forwards a request to Google and returns status and text', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, text: async () => 'body' }));
    const { call } = setup({ fetchImpl });
    const result = await call('sync:fetch', 'https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: { A: 'b' },
      body: 'x',
    });
    expect(result).toEqual({ ok: true, status: 200, text: 'body' });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://www.googleapis.com/drive/v3/files',
      expect.objectContaining({ method: 'POST', body: 'x', redirect: 'error' }),
    );
  });

  it('refuses addresses outside Google and plain http', async () => {
    const fetchImpl = vi.fn();
    const { call } = setup({ fetchImpl });
    for (const url of [
      'https://evil.example/x',
      'http://www.googleapis.com/x',
      'https://www.googleapis.com.evil.example/x',
      'file:///etc/passwd',
      'not a url',
    ]) {
      await expect(call('sync:fetch', url)).rejects.toThrow('not allowed');
    }
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(isAllowedUrl('https://oauth2.googleapis.com/token')).toBe(true);
  });

  it('opens only the Google device login page in the browser', async () => {
    const host = { openExternal: vi.fn(async () => {}), writeClipboard: vi.fn() };
    const { call } = setup({ host });
    await call('sync:open-login', 'https://www.google.com/device');
    expect(host.openExternal).toHaveBeenCalledWith('https://www.google.com/device');
    await call('sync:open-login', 'https://www.google.com/device\t');
    expect(host.openExternal).toHaveBeenLastCalledWith('https://www.google.com/device');
    for (const url of [
      'https://evil.example/device',
      'http://www.google.com/device',
      'https://www.google.com.evil.example/device',
      'https://www.google.com/other',
      'https://www.google.com/devices',
      'file:///etc/passwd',
      'not a url',
    ]) {
      await expect(call('sync:open-login', url)).rejects.toThrow('not allowed');
    }
    expect(host.openExternal).toHaveBeenCalledTimes(2);
    expect(isLoginUrl('https://accounts.google.com/device')).toBe(true);
  });

  it('copies short text to the clipboard and refuses anything else', async () => {
    const host = { openExternal: vi.fn(), writeClipboard: vi.fn() };
    const { call } = setup({ host });
    await call('sync:copy-text', 'WXYZ-1234');
    expect(host.writeClipboard).toHaveBeenCalledWith('WXYZ-1234');
    expect(() => call('sync:copy-text', 'x'.repeat(500))).toThrow('cannot be copied');
    expect(() => call('sync:copy-text', { a: 1 })).toThrow('cannot be copied');
    expect(host.writeClipboard).toHaveBeenCalledOnce();
  });

  it('refuses untrusted senders for the browser and clipboard calls', () => {
    const host = { openExternal: vi.fn(), writeClipboard: vi.fn() };
    const { call } = setup({ trusted: false, host });
    expect(() => call('sync:open-login', 'https://www.google.com/device')).toThrow('untrusted');
    expect(() => call('sync:copy-text', 'x')).toThrow('untrusted');
    expect(host.openExternal).not.toHaveBeenCalled();
    expect(host.writeClipboard).not.toHaveBeenCalled();
  });
});

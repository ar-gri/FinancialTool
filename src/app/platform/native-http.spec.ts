import { describe, expect, it, vi } from 'vitest';
import { nativeHttpFetch, nativeSyncFetch } from './native-http';

function shell(result: unknown | Error) {
  const nativePromise = vi.fn(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  return { win: { Capacitor: { nativePromise } }, nativePromise };
}

describe('nativeHttpFetch', () => {
  it('is null outside the Capacitor shell', () => {
    expect(nativeHttpFetch({})).toBeNull();
  });

  it('calls CapacitorHttp.request, so the WebView CORS rules do not apply', async () => {
    const { win, nativePromise } = shell({ status: 200, headers: {}, data: '{"a":1}' });
    const res = await nativeHttpFetch(win)!('https://api.comdirect.de/x', { method: 'GET' });
    expect(nativePromise).toHaveBeenCalledWith(
      'CapacitorHttp',
      'request',
      expect.objectContaining({ url: 'https://api.comdirect.de/x', method: 'GET' }),
    );
    expect(res.ok).toBe(true);
    expect(await res.json()).toEqual({ a: 1 });
  });

  it('hands form and JSON bodies to the plugin as objects', async () => {
    const { win, nativePromise } = shell({ status: 200, data: '{}' });
    const http = nativeHttpFetch(win)!;
    await http('u', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'a=1&b=two',
    });
    await http('u', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"c":3}',
    });
    const bodies = (
      nativePromise.mock.calls as unknown as [string, string, { data: unknown }][]
    ).map((c) => c[2].data);
    expect(bodies).toEqual([{ a: '1', b: 'two' }, { c: 3 }]);
  });

  it('reads response headers case-insensitively and reports non-2xx as not ok', async () => {
    const { win } = shell({ status: 401, headers: { 'X-Once-Authentication-Info': 'abc' } });
    const res = await nativeHttpFetch(win)!('u');
    expect(res.ok).toBe(false);
    expect(res.headers.get('x-once-authentication-info')).toBe('abc');
    expect(res.headers.get('missing')).toBeNull();
  });

  it('rejects on a network failure and on abort', async () => {
    await expect(nativeHttpFetch(shell(new Error('offline')).win)!('u')).rejects.toThrow('offline');
    const never = { Capacitor: { nativePromise: () => new Promise(() => {}) } };
    await expect(nativeHttpFetch(never)!('u', { signal: AbortSignal.abort() })).rejects.toThrow(
      'aborted',
    );
  });
});

describe('nativeSyncFetch', () => {
  it('is null outside the Capacitor shell', () => {
    expect(nativeSyncFetch({})).toBeNull();
  });

  it('returns the body as text, also when it is not JSON', async () => {
    const { win } = shell({ status: 200, data: 'AAAA/base64+text==' });
    const res = await nativeSyncFetch(win)!('https://www.googleapis.com/x');
    expect(res.ok).toBe(true);
    expect(await res.text()).toBe('AAAA/base64+text==');
  });

  it('turns an already parsed JSON body back into text', async () => {
    const { win } = shell({ status: 200, data: { a: 1 } });
    expect(await (await nativeSyncFetch(win)!('u')).text()).toBe('{"a":1}');
  });
});

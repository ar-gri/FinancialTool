import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const { webPreferences, hardenWindow, isAppUrl, createSenderCheck, guardIpc } = createRequire(
  import.meta.url,
)('./window-security.js');

const INDEX = '/app/dist/index.html';
const APP_URL = 'file:///app/dist/index.html';

describe('webPreferences', () => {
  it('sets isolation, sandbox and no Node integration explicitly', () => {
    expect(webPreferences('/p/preload.js', {})).toMatchObject({
      preload: '/p/preload.js',
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    });
  });

  it('keeps DevTools off unless asked for', () => {
    expect(webPreferences('p', {}).devTools).toBe(false);
    expect(webPreferences('p', { KAKEIBO_DEVTOOLS: '0' }).devTools).toBe(false);
    expect(webPreferences('p', { KAKEIBO_DEVTOOLS: '1' }).devTools).toBe(true);
  });
});

describe('isAppUrl', () => {
  it('accepts the app page with any hash and nothing else', () => {
    expect(isAppUrl(APP_URL, APP_URL)).toBe(true);
    expect(isAppUrl(`${APP_URL}#/budgets`, APP_URL)).toBe(true);
    // The router's first navigation turns index.html into the folder URL.
    expect(isAppUrl('file:///app/dist/#/overview', APP_URL)).toBe(true);
    expect(isAppUrl('file:///app/dist/', APP_URL)).toBe(true);
    expect(isAppUrl('file:///app/', APP_URL)).toBe(false);
    expect(isAppUrl(`${APP_URL}?x=1`, APP_URL)).toBe(false);
    expect(isAppUrl('https://example.com/', APP_URL)).toBe(false);
    expect(isAppUrl('file:///etc/passwd', APP_URL)).toBe(false);
    expect(isAppUrl('file:///app/dist/other.html', APP_URL)).toBe(false);
    expect(isAppUrl('not a url', APP_URL)).toBe(false);
  });
});

describe('hardenWindow', () => {
  function fakeWindow() {
    const handlers = {};
    const session = { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() };
    const webContents = {
      session,
      setWindowOpenHandler: vi.fn(),
      on: vi.fn((name, fn) => (handlers[name] = fn)),
    };
    hardenWindow({ webContents }, INDEX);
    return { webContents, session, handlers };
  }

  it('denies new windows', () => {
    const { webContents } = fakeWindow();
    expect(webContents.setWindowOpenHandler.mock.calls[0][0]()).toEqual({ action: 'deny' });
  });

  it('blocks navigation and redirects away from the app but not within it', () => {
    const { handlers } = fakeWindow();
    for (const name of ['will-navigate', 'will-redirect']) {
      const away = { preventDefault: vi.fn() };
      handlers[name](away, 'https://example.com/login');
      expect(away.preventDefault).toHaveBeenCalled();
      const within = { preventDefault: vi.fn() };
      handlers[name](within, `${APP_URL}#/goals`);
      expect(within.preventDefault).not.toHaveBeenCalled();
    }
  });

  it('denies every permission request and check', () => {
    const { session } = fakeWindow();
    const callback = vi.fn();
    session.setPermissionRequestHandler.mock.calls[0][0]({}, 'media', callback);
    expect(callback).toHaveBeenCalledWith(false);
    expect(session.setPermissionCheckHandler.mock.calls[0][0]()).toBe(false);
  });
});

describe('createSenderCheck and guardIpc', () => {
  const check = createSenderCheck(INDEX);
  const mainFrame = { url: 'file:///app/dist/#/budgets' };
  const event = (frame, main = mainFrame) => ({ senderFrame: frame, sender: { mainFrame: main } });

  it('trusts the top frame of the app page', () => {
    expect(check(event(mainFrame))).toBe(true);
  });

  it('refuses other pages, sub-frames and events without a frame', () => {
    const other = { url: 'https://example.com/' };
    expect(check(event(other, other))).toBe(false);
    expect(check(event({ url: APP_URL }, mainFrame))).toBe(false);
    expect(check({ sender: { mainFrame } })).toBe(false);
    expect(check(undefined)).toBe(false);
  });

  it('runs the handler for a trusted sender and passes the arguments without the event', async () => {
    const handler = vi.fn(async (a, b) => a + b);
    expect(await guardIpc(check, handler)(event(mainFrame), 1, 2)).toBe(3);
  });

  it('refuses an untrusted sender before the handler runs', () => {
    const handler = vi.fn();
    const other = { url: 'https://example.com/' };
    expect(() => guardIpc(check, handler)(event(other, other), 1)).toThrow(/untrusted/);
    expect(handler).not.toHaveBeenCalled();
  });
});

import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const { webPreferences, hardenWindow, isAppUrl } = createRequire(import.meta.url)(
  './window-security.js',
);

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

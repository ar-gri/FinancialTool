import { describe, expect, it } from 'vitest';
import { detectPlatform } from './platform';
import { createStorageBridge } from './storage';

describe('detectPlatform', () => {
  it('detects Electron by the preload bridge', () => {
    expect(detectPlatform({ kakeibo: {} })).toBe('electron');
  });

  it('detects Capacitor on a native platform', () => {
    expect(detectPlatform({ Capacitor: { isNativePlatform: () => true } })).toBe('capacitor');
  });

  it('treats the Capacitor web runtime as a browser', () => {
    expect(detectPlatform({ Capacitor: { isNativePlatform: () => false } })).toBe('browser');
  });

  it('falls back to browser', () => {
    expect(detectPlatform({})).toBe('browser');
  });
});

describe('createStorageBridge', () => {
  const localStorage = new Map<string, string>();
  const fakeStorage = {
    getItem: (k: string) => localStorage.get(k) ?? null,
    setItem: (k: string, v: string) => void localStorage.set(k, v),
    removeItem: (k: string) => void localStorage.delete(k),
  } as unknown as Storage;

  it('uses the preload bridge in Electron', async () => {
    const data = { version: 1 };
    const bridge = { load: async () => data, save: async () => {} };
    const result = createStorageBridge({ kakeibo: bridge, localStorage: fakeStorage } as never);
    expect(await result.load()).toBe(data);
  });

  it('uses localStorage in Capacitor', async () => {
    const win = { Capacitor: { isNativePlatform: () => true }, localStorage: fakeStorage };
    const bridge = createStorageBridge(win as never);
    await bridge.save({ version: 1 } as never);
    expect(localStorage.get('kakeibo')).toContain('"version":1');
  });
});

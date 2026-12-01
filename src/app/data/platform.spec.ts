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

  it('uses the Filesystem plugin in Capacitor', async () => {
    const files = new Map<string, string>();
    const plugin = {
      writeFile: async (o: { path: string; data: string }) => void files.set(o.path, o.data),
      rename: async (o: { from: string; to: string }) => {
        files.set(o.to, files.get(o.from)!);
        files.delete(o.from);
      },
    };
    const win = {
      Capacitor: { isNativePlatform: () => true, registerPlugin: () => plugin },
      localStorage: fakeStorage,
    };
    const bridge = createStorageBridge(win as never);
    await bridge.save({ version: 1 } as never);
    expect(files.get('kakeibo.json')).toContain('"version": 1');
    expect(localStorage.has('kakeibo')).toBe(false);
  });

  it('falls back to localStorage when Capacitor offers no plugin registry', async () => {
    const win = { Capacitor: { isNativePlatform: () => true }, localStorage: fakeStorage };
    await createStorageBridge(win as never).save({ version: 1 } as never);
    expect(localStorage.get('kakeibo')).toContain('"version":1');
  });
});

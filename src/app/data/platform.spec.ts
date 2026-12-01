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
    const nativePromise = async (_plugin: string, method: string, o: Record<string, string>) => {
      if (method === 'readdir') return { files: [...files.keys()].map((name) => ({ name })) };
      if (method === 'writeFile') files.set(o['path'], o['data']);
      if (method === 'rename') {
        files.set(o['to'], files.get(o['from'])!);
        files.delete(o['from']);
      }
      return {};
    };
    const win = {
      Capacitor: { isNativePlatform: () => true, nativePromise },
      localStorage: fakeStorage,
    };
    const bridge = createStorageBridge(win as never);
    await bridge.save({ version: 1 } as never);
    expect(files.get('kakeibo.json')).toContain('"version": 1');
    expect(localStorage.has('kakeibo')).toBe(false);
  });

  it('falls back to localStorage when Capacitor offers no native bridge', async () => {
    const win = { Capacitor: { isNativePlatform: () => true }, localStorage: fakeStorage };
    await createStorageBridge(win as never).save({ version: 1 } as never);
    expect(localStorage.get('kakeibo')).toContain('"version":1');
  });
});

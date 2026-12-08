import { ComdirectBridge } from '../comdirect/comdirect-bridge';
import { StorageBridge } from '../data/storage';
import { SyncRequest } from '../sync/google-drive';
import { SyncPlatform } from '../sync/sync-platform';

/** The sync part of the preload object: secrets and HTTP go through the main process. */
export interface PreloadSync {
  secretGet(name: string): Promise<string | null>;
  secretSet(name: string, value: string): Promise<void>;
  secretRemove(name: string): Promise<void>;
  secretClear(): Promise<void>;
  /** The main process answers with the body already read as text. */
  fetch(url: string, init?: SyncRequest): Promise<{ ok: boolean; status: number; text: string }>;
  openLogin?(url: string): Promise<void>;
  copyText?(text: string): Promise<void>;
}

declare global {
  interface Window {
    /** Set by `preload.js` through `contextBridge`; absent in a plain browser. */
    kakeibo?: Omit<StorageBridge, 'sync'> & { sync?: PreloadSync };
  }
}

/** The only place in the renderer that reads the preload object. */
export function electronBridge(win: Pick<Window, 'kakeibo'> = window): StorageBridge | null {
  const api = win.kakeibo;
  if (!api) return null;
  const { saveReceipt, readReceipt, reset, comdirect, sync } = api;
  return {
    load: () => api.load(),
    save: (data) => api.save(data),
    // Kept absent when the preload does not offer them, so `canAttachReceipt` stays accurate.
    ...(saveReceipt && {
      saveReceipt: (bytes: Uint8Array, mimeType: string) => api.saveReceipt!(bytes, mimeType),
    }),
    ...(readReceipt && { readReceipt: (path: string) => api.readReceipt!(path) }),
    ...(reset && { reset: () => api.reset!() }),
    ...(comdirect && { comdirect: wrapComdirect(comdirect) }),
    ...(sync && { sync: wrapSync(sync) }),
  };
}

function wrapSync(api: PreloadSync): SyncPlatform {
  return {
    secrets: {
      get: (name) => api.secretGet(name),
      set: (name, value) => api.secretSet(name, value),
      remove: (name) => api.secretRemove(name),
      clear: () => api.secretClear(),
    },
    fetch: async (url, init) => {
      const response = await api.fetch(url, init);
      return { ok: response.ok, status: response.status, text: async () => response.text };
    },
    ...(api.openLogin && { openLogin: (url: string) => api.openLogin!(url) }),
    ...(api.copyText && { copyText: (text: string) => api.copyText!(text) }),
  };
}

function wrapComdirect(api: ComdirectBridge): ComdirectBridge {
  return {
    status: () => api.status(),
    saveCredentials: (credentials, masterPassword) =>
      api.saveCredentials(credentials, masterPassword),
    unlock: (masterPassword) => api.unlock(masterPassword),
    clear: () => api.clear(),
    startLogin: (login) => api.startLogin(login),
    confirmTan: (tan) => api.confirmTan(tan),
    cancelLogin: () => api.cancelLogin(),
    ...(api.reconnect && {
      reconnect: (masterPassword?: string) => api.reconnect!(masterPassword),
    }),
    ...(api.forgetLogin && { forgetLogin: () => api.forgetLogin!() }),
    fetchTransactions: (windowDays) => api.fetchTransactions(windowDays),
    ...(api.setBackground && { setBackground: (enabled: boolean) => api.setBackground!(enabled) }),
  };
}

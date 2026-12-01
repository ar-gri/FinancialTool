import { ComdirectBridge } from '../comdirect/comdirect-bridge';
import { StorageBridge } from '../data/storage';

declare global {
  interface Window {
    /** Set by `preload.js` through `contextBridge`; absent in a plain browser. */
    kakeibo?: StorageBridge;
  }
}

/** The only place in the renderer that reads the preload object. */
export function electronBridge(win: Pick<Window, 'kakeibo'> = window): StorageBridge | null {
  const api = win.kakeibo;
  if (!api) return null;
  const { saveReceipt, readReceipt, reset, comdirect } = api;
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
    fetchTransactions: (windowDays) => api.fetchTransactions(windowDays),
  };
}

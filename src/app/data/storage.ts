import { InjectionToken } from '@angular/core';
import { ComdirectBridge } from '../comdirect/comdirect-bridge';
import { STORE_VERSION, StoreData } from './model';

/** Loads and saves the whole data set, and deletes it again. */
export interface StorageApi {
  load(): Promise<StoreData | null>;
  save(data: StoreData): Promise<void>;
  /**
   * Deletes everything stored: the data, the receipts and, in Electron, the comdirect login.
   * Optional so that test doubles need not implement it.
   */
  reset?(): Promise<void>;
}

/** Receipt images. Optional on `StorageBridge` so that test doubles need not implement it. */
export interface ReceiptApi {
  /**
   * Stores a receipt image and returns the value for `Transaction.receipt`: a path relative to
   * the data directory in Electron, a data URL in the browser. Rejects for unsupported types.
   */
  saveReceipt(bytes: Uint8Array, mimeType: string): Promise<string>;
}

/**
 * Everything the renderer needs from the platform it runs on. Electron implements it through the
 * preload script (`platform/electron-platform.ts`); the browser fallback is below.
 */
export interface StorageBridge extends StorageApi, Partial<ReceiptApi> {
  /** Comdirect login held in the OS keychain; absent in a plain browser. */
  comdirect?: ComdirectBridge;
}

declare global {
  interface Window {
    kakeibo?: StorageBridge;
  }
}

const LOCAL_STORAGE_KEY = 'kakeibo';

/** Image types accepted as receipts; the same list as in `electron/storage.js`. */
export const RECEIPT_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/heic'];

/** Used in a plain browser (`ng serve`), where there is no Electron main process. */
export function createLocalStorageBridge(storage: Storage): StorageBridge {
  return {
    async load() {
      const text = storage.getItem(LOCAL_STORAGE_KEY);
      if (!text) return null;
      try {
        const data = JSON.parse(text);
        return data?.version === STORE_VERSION ? (data as StoreData) : null;
      } catch {
        return null;
      }
    },
    async save(data) {
      storage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
    },
    // Everything the app keeps in the browser sits under this one key; a new key must be removed here too.
    async reset() {
      storage.removeItem(LOCAL_STORAGE_KEY);
    },
    async saveReceipt(bytes, mimeType) {
      if (!RECEIPT_TYPES.includes(mimeType))
        throw new Error(`Unsupported receipt type: ${mimeType}`);
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return `data:${mimeType};base64,${btoa(binary)}`;
    },
  };
}

export const STORAGE = new InjectionToken<StorageBridge>('STORAGE', {
  providedIn: 'root',
  factory: () => window.kakeibo ?? createLocalStorageBridge(localStorage),
});

import { InjectionToken } from '@angular/core';
import { ComdirectBridge, SecretsApi } from '../comdirect/comdirect-bridge';
import { capacitorBridge } from '../platform/capacitor-bridge';
import { nativeCamera, ReceiptCamera } from '../platform/capacitor-camera';
import { nativeReceiptReader, ReceiptReader } from '../platform/receipt-ocr';
import { createComdirectClient } from '../comdirect/comdirect-client';
import { createPhoneComdirect } from '../comdirect/phone-comdirect';
import { nativeHttpFetch, nativeSyncFetch } from '../platform/native-http';
import {
  createKeystoreSecrets,
  createSyncSecrets,
  nativeSecureStorage,
} from '../platform/keystore-secrets';
import { electronBridge } from '../platform/preload-bridge';
import { SyncPlatform } from '../sync/sync-platform';
import { STORE_VERSION, StoreData } from './model';
import { detectPlatform } from './platform';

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
  /**
   * Reads a receipt by the value `saveReceipt` returned. Rejects for anything else; a data URL
   * needs no reading, so the browser fallback does not offer this.
   */
  readReceipt(path: string): Promise<{ bytes: Uint8Array; mimeType: string }>;
  /**
   * A URL an `<img>` can show for a stored receipt, or null when the platform cannot display
   * it. Absent where receipts cannot be displayed at all (Electron).
   */
  receiptUrl(receipt: string): Promise<string | null>;
}

/** Hands a finished export file to the user where the browser cannot download it. */
export interface FileExportApi {
  /** Resolves `true` when the file was handed over, `false` when the user cancelled. */
  exportFile(name: string, text: string): Promise<boolean>;
}

/**
 * Everything the renderer needs from the platform it runs on. Electron implements it through the
 * preload script (`platform/preload-bridge.ts`); the browser fallback is below.
 */
export interface StorageBridge extends StorageApi, Partial<ReceiptApi>, Partial<FileExportApi> {
  /** Comdirect login held in the OS keychain; absent in a plain browser. */
  comdirect?: ComdirectBridge;
  /** Comdirect secrets in the Android Keystore or iOS Keychain; set on Capacitor only. */
  secrets?: SecretsApi;
  /** Takes or picks a receipt photo; set on Capacitor only. */
  camera?: ReceiptCamera;
  /** Reads text from a receipt photo on the device; set on Capacitor only. */
  receiptReader?: ReceiptReader;
  /** Secret storage and HTTP for the device sync; absent in a plain browser. */
  sync?: SyncPlatform;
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
    async receiptUrl(receipt) {
      return receipt.startsWith('data:') ? receipt : null;
    },
  };
}

export const STORAGE = new InjectionToken<StorageBridge>('STORAGE', {
  providedIn: 'root',
  factory: () => createStorageBridge(window),
});
/**
 * Picks the storage for the host shell; a plain browser falls back to `localStorage`. On
 * Capacitor the comdirect secrets go to the keystore, and `reset` clears them with the data.
 */
export function createStorageBridge(win: Window): StorageBridge {
  const platform = detectPlatform(win);
  const bridge =
    (platform === 'electron' ? electronBridge(win) : null) ??
    (platform === 'capacitor' ? capacitorBridge(win) : null) ??
    createLocalStorageBridge(win.localStorage);
  if (platform !== 'capacitor') return bridge;
  const camera = nativeCamera(win) ?? undefined;
  const receiptReader = nativeReceiptReader(win) ?? undefined;
  const plugin = nativeSecureStorage(win);
  if (!plugin) return { ...bridge, camera, receiptReader };
  const secrets = createKeystoreSecrets(plugin);
  const fetch = nativeHttpFetch(win);
  const syncSecrets = createSyncSecrets(plugin);
  const syncFetch = nativeSyncFetch(win);
  const sync = syncFetch ? { secrets: syncSecrets, fetch: syncFetch } : undefined;
  const comdirect = fetch
    ? createPhoneComdirect({
        secrets,
        client: createComdirectClient({
          fetch,
          readCredentials: async () => {
            const credentials = await secrets.readCredentials();
            if (!credentials) throw new Error('no credentials');
            return credentials;
          },
        }),
      })
    : undefined;
  return {
    ...bridge,
    camera,
    receiptReader,
    secrets,
    comdirect,
    sync,
    async reset() {
      await bridge.reset?.();
      await syncSecrets.clear();
      const result = await secrets.clear();
      if (!result.ok) throw new Error(result.message);
    },
  };
}

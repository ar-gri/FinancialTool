import { InjectionToken } from '@angular/core';
import { STORE_VERSION, StoreData } from './model';

/** What the Electron preload script exposes as `window.kakeibo`. */
export interface StorageBridge {
  load(): Promise<StoreData | null>;
  save(data: StoreData): Promise<void>;
  /** True when the app was started with `KAKEIBO_SEED=1`. */
  seed: boolean;
}

declare global {
  interface Window {
    kakeibo?: StorageBridge;
  }
}

const LOCAL_STORAGE_KEY = 'kakeibo';

/** Used in a plain browser (`ng serve`), where there is no Electron main process. */
export function createLocalStorageBridge(storage: Storage): StorageBridge {
  return {
    seed: false,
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
  };
}

export const STORAGE = new InjectionToken<StorageBridge>('STORAGE', {
  providedIn: 'root',
  factory: () => window.kakeibo ?? createLocalStorageBridge(localStorage),
});

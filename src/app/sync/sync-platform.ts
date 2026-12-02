import { SyncFetch } from './google-drive';

/** Named secrets of the sync, kept in the Android Keystore or the desktop keychain. */
export interface SyncSecrets {
  get(name: string): Promise<string | null>;
  set(name: string, value: string): Promise<void>;
  remove(name: string): Promise<void>;
  /** Removes every sync secret. */
  clear(): Promise<void>;
}

/** What the sync needs from the host shell. */
export interface SyncPlatform {
  secrets: SyncSecrets;
  fetch: SyncFetch;
}

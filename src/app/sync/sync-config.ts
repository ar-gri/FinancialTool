import { SyncSecrets } from './sync-platform';

/** What the user entered in the sync view, plus the login that followed. */
export interface SyncSettings {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  passphrase: string;
  /** Set once the user approved the app on google.com/device; `null` before and after a disconnect. */
  refreshToken: string | null;
}

export const EMPTY_SYNC_SETTINGS: SyncSettings = {
  enabled: false,
  clientId: '',
  clientSecret: '',
  passphrase: '',
  refreshToken: null,
};

const TEXT_FIELDS = ['clientId', 'clientSecret', 'passphrase'] as const;

/** Reads and writes the sync settings; every value lives in the secret store, none in the data file. */
export interface SyncConfig {
  load(): Promise<SyncSettings>;
  save(changes: Partial<SyncSettings>): Promise<void>;
  /** Removes the settings and, with them, the login. */
  clear(): Promise<void>;
}

export function createSyncConfig(secrets: SyncSecrets): SyncConfig {
  async function saveOrRemove(name: string, value: string | null): Promise<void> {
    if (value) await secrets.set(name, value);
    else await secrets.remove(name);
  }
  return {
    async load() {
      const [enabled, refreshToken, ...text] = await Promise.all([
        secrets.get('enabled'),
        secrets.get('refreshToken'),
        ...TEXT_FIELDS.map((name) => secrets.get(name)),
      ]);
      return {
        enabled: enabled === 'true',
        refreshToken,
        clientId: text[0] ?? '',
        clientSecret: text[1] ?? '',
        passphrase: text[2] ?? '',
      };
    },
    async save(changes) {
      if (changes.enabled !== undefined) await secrets.set('enabled', String(changes.enabled));
      if (changes.refreshToken !== undefined)
        await saveOrRemove('refreshToken', changes.refreshToken);
      for (const name of TEXT_FIELDS) {
        if (changes[name] !== undefined) await saveOrRemove(name, changes[name]!.trim());
      }
    },
    clear: () => secrets.clear(),
  };
}

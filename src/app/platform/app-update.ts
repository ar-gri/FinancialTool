import { HttpFetch, nativeHttpFetch } from './native-http';

const LATEST_RELEASE_URL = 'https://api.github.com/repos/ar-gri/FinancialTool/releases/latest';

/** The native `AppUpdate` plugin (`AppUpdatePlugin.java`). */
export interface AppUpdatePlugin {
  getVersion(): Promise<{ version: string }>;
  install(options: { url: string }): Promise<void>;
}

/** A published release that is newer than the installed app. */
export interface AvailableUpdate {
  version: string;
  apkUrl: string;
}

export interface AppUpdate {
  /**
   * The newer release, or `null` when the app is current or the device is offline. Rejects with
   * `code` `HTTP` and the `status` when GitHub answers with an error (a private repository gives 404).
   */
  check(): Promise<AvailableUpdate | null>;
  /** Downloads the APK and opens the system installer; rejects with `code` `PERMISSION` or `DOWNLOAD`. */
  install(update: AvailableUpdate): Promise<void>;
}

/** `1.2.3` or `v1.2.3` as numbers; anything else (a pre-release suffix, text) is not a version. */
export function parseVersion(text: string): number[] | null {
  const match = /^v?(\d+(?:\.\d+)*)$/.exec(text.trim());
  return match ? match[1].split('.').map(Number) : null;
}

/** True when `latest` is a higher version than `current`; unreadable versions never count as newer. */
export function isNewer(latest: string, current: string): boolean {
  const next = parseVersion(latest);
  const installed = parseVersion(current);
  if (!next || !installed) return false;
  for (let i = 0; i < Math.max(next.length, installed.length); i++) {
    const difference = (next[i] ?? 0) - (installed[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** Reads the GitHub release JSON; `null` when it is not newer than `current` or has no APK. */
export function findUpdate(release: unknown, current: string): AvailableUpdate | null {
  const { tag_name: tag, assets } = (release ?? {}) as { tag_name?: unknown; assets?: unknown };
  if (typeof tag !== 'string' || !isNewer(tag, current) || !Array.isArray(assets)) return null;
  for (const asset of assets as { name?: unknown; browser_download_url?: unknown }[]) {
    if (
      typeof asset?.name === 'string' &&
      asset.name.endsWith('.apk') &&
      typeof asset.browser_download_url === 'string'
    ) {
      return { version: tag.replace(/^v/, ''), apkUrl: asset.browser_download_url };
    }
  }
  return null;
}

interface CapacitorGlobal {
  nativePromise?: (plugin: string, method: string, options: object) => Promise<unknown>;
}

/** The plugin through `Capacitor.nativePromise`, as the other native bridges do. `null` outside Capacitor. */
export function nativeAppUpdate(win: object): AppUpdatePlugin | null {
  const capacitor = (win as { Capacitor?: CapacitorGlobal }).Capacitor;
  const call = capacitor?.nativePromise;
  if (!call) return null;
  const method = (name: string) => (options?: object) =>
    call.call(capacitor, 'AppUpdate', name, options ?? {});
  return { getVersion: method('getVersion'), install: method('install') } as AppUpdatePlugin;
}

export function createAppUpdate(plugin: AppUpdatePlugin, fetch: HttpFetch): AppUpdate {
  return {
    async check() {
      try {
        const [{ version }, response] = await Promise.all([
          plugin.getVersion(),
          fetch(LATEST_RELEASE_URL, { headers: { Accept: 'application/vnd.github+json' } }),
        ]);
        if (!response.ok)
          throw Object.assign(new Error('HTTP ' + response.status), {
            code: 'HTTP',
            status: response.status,
          });
        return findUpdate(await response.json(), version);
      } catch (error) {
        if ((error as { code?: string }).code === 'HTTP') throw error;
        // Offline: the next launch tries again.
        return null;
      }
    },
    install: (update) => plugin.install({ url: update.apkUrl }),
  };
}

/** The updater for the Android app; `null` in Electron and the browser, which have no APK to install. */
export function createAppUpdateFor(win: object): AppUpdate | null {
  const plugin = nativeAppUpdate(win);
  const fetch = nativeHttpFetch(win);
  return plugin && fetch ? createAppUpdate(plugin, fetch) : null;
}

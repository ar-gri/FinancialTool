import {
  createAppUpdate,
  createAppUpdateFor,
  findUpdate,
  isNewer,
  parseVersion,
} from './app-update';
import { HttpFetch } from './native-http';

const release = (tag: string, assets: unknown[] = [apk('FinancialTool-1.2.0.apk')]) => ({
  tag_name: tag,
  assets,
});
const apk = (name: string) => ({
  name,
  browser_download_url: `https://github.com/ar-gri/FinancialTool/releases/download/v1.2.0/${name}`,
});

describe('parseVersion', () => {
  it('reads plain and v-prefixed versions', () => {
    expect(parseVersion('1.2.3')).toEqual([1, 2, 3]);
    expect(parseVersion('v10.0')).toEqual([10, 0]);
  });

  it('rejects text and pre-release suffixes', () => {
    expect(parseVersion('latest')).toBeNull();
    expect(parseVersion('v1.2.0-rc1')).toBeNull();
    expect(parseVersion('')).toBeNull();
  });
});

describe('isNewer', () => {
  it('compares numbers, not text', () => {
    expect(isNewer('v1.10.0', '1.9.0')).toBe(true);
    expect(isNewer('v1.2.1', '1.2.0')).toBe(true);
    expect(isNewer('v2.0.0', '1.99.99')).toBe(true);
  });

  it('is false for the same or an older version', () => {
    expect(isNewer('v1.2.0', '1.2.0')).toBe(false);
    expect(isNewer('v1.0.0', '1.0')).toBe(false);
    expect(isNewer('v1.1.0', '1.2.0')).toBe(false);
  });

  it('is false when either side is not a version', () => {
    expect(isNewer('nightly', '1.0')).toBe(false);
    expect(isNewer('v2.0.0', 'dev')).toBe(false);
  });
});

describe('findUpdate', () => {
  it('returns the version and the APK address of a newer release', () => {
    expect(findUpdate(release('v1.2.0'), '1.1.0')).toEqual({
      version: '1.2.0',
      apkUrl:
        'https://github.com/ar-gri/FinancialTool/releases/download/v1.2.0/FinancialTool-1.2.0.apk',
    });
  });

  it('is null for a release that is not newer', () => {
    expect(findUpdate(release('v1.2.0'), '1.2.0')).toBeNull();
  });

  it('is null when the release has no APK', () => {
    expect(findUpdate(release('v1.2.0', [apk('notes.txt')]), '1.1.0')).toBeNull();
    expect(findUpdate(release('v1.2.0', []), '1.1.0')).toBeNull();
  });

  it('is null for a malformed answer', () => {
    expect(findUpdate(null, '1.0')).toBeNull();
    expect(findUpdate({ message: 'rate limit exceeded' }, '1.0')).toBeNull();
    expect(findUpdate({ tag_name: 'v2.0.0', assets: 'none' }, '1.0')).toBeNull();
  });
});

describe('createAppUpdate', () => {
  const plugin = (version = '1.1.0') => ({
    getVersion: vi.fn().mockResolvedValue({ version }),
    install: vi.fn().mockResolvedValue(undefined),
  });
  const respond = (ok: boolean, body: unknown): HttpFetch =>
    vi.fn().mockResolvedValue({
      ok,
      status: ok ? 200 : 403,
      headers: { get: () => null },
      json: async () => body,
    });

  it('finds a newer release for the installed version', async () => {
    const update = await createAppUpdate(plugin(), respond(true, release('v1.2.0'))).check();
    expect(update?.version).toBe('1.2.0');
  });

  it('finds nothing when the app is current', async () => {
    expect(
      await createAppUpdate(plugin('1.2.0'), respond(true, release('v1.2.0'))).check(),
    ).toBeNull();
  });

  it('rejects with the status when GitHub answers with an error', async () => {
    const check = createAppUpdate(plugin(), respond(false, { message: 'limit' })).check();
    await expect(check).rejects.toMatchObject({ code: 'HTTP', status: 403 });
  });

  it('finds nothing when the request fails', async () => {
    const offline: HttpFetch = () => Promise.reject(new Error('offline'));
    expect(await createAppUpdate(plugin(), offline).check()).toBeNull();
  });

  it('passes the APK address to the plugin on install', async () => {
    const native = plugin();
    await createAppUpdate(native, respond(true, {})).install({
      version: '1.2.0',
      apkUrl: 'https://x/a.apk',
    });
    expect(native.install).toHaveBeenCalledWith({ url: 'https://x/a.apk' });
  });
});

describe('createAppUpdateFor', () => {
  it('is null without the Capacitor shell', () => {
    expect(createAppUpdateFor({})).toBeNull();
  });

  it('is available with the Capacitor bridge', () => {
    expect(createAppUpdateFor({ Capacitor: { nativePromise: vi.fn() } })).not.toBeNull();
  });
});

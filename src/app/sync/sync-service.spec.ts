import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE, StorageBridge } from '../data/storage';
import { Store } from '../data/store';
import { SyncFetch } from './google-drive';
import { SyncSecrets } from './sync-platform';
import { CHANGE_SYNC_DELAY_MS, SyncService } from './sync-service';

function memorySecrets(): SyncSecrets & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    get: async (n) => entries.get(n) ?? null,
    set: async (n, v) => void entries.set(n, v),
    remove: async (n) => void entries.delete(n),
    clear: async () => entries.clear(),
  };
}

/** Answers like Google: device code, pending once, then tokens; Drive calls fail unless handled. */
function googleFetch(handlers: Record<string, (init?: { body?: string }) => unknown> = {}) {
  const urls: string[] = [];
  let polls = 0;
  const fetch: SyncFetch = async (url, init) => {
    urls.push(url);
    const reply = (status: number, body: unknown) => ({
      ok: status < 300,
      status,
      text: async () => JSON.stringify(body),
    });
    if (url.endsWith('/device/code')) {
      return reply(200, {
        device_code: 'd',
        user_code: 'ABCD-1234',
        verification_url: 'https://www.google.com/device',
        expires_in: 600,
        interval: 0,
      });
    }
    if (url.endsWith('/token') && init?.body?.includes('device_code')) {
      return ++polls === 1
        ? reply(428, { error: 'authorization_pending' })
        : reply(200, { refresh_token: 'refresh-1', access_token: 'a' });
    }
    if (url.endsWith('/token')) return reply(200, { access_token: 'a', expires_in: 3600 });
    const custom = Object.entries(handlers).find(([part]) => url.includes(part));
    return custom ? (custom[1](init) as never) : reply(500, {});
  };
  return { fetch, urls };
}

function setup(fetch: SyncFetch | null = googleFetch().fetch) {
  const secrets = memorySecrets();
  const bridge = {
    load: async () => null,
    save: async () => {},
    sync: fetch ? { secrets, fetch } : undefined,
  } as StorageBridge;
  TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: bridge }] });
  return { service: TestBed.inject(SyncService), secrets, store: TestBed.inject(Store) };
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());

describe('SyncService', () => {
  it('is unavailable where the shell offers no sync', async () => {
    const { service } = setup(null);
    expect(service.available).toBe(false);
    await service.start();
    await service.connect();
    expect(service.settings().enabled).toBe(false);
  });

  it('reports the startup as done where sync does not exist, and after start() elsewhere', async () => {
    expect(setup(null).service.startupDone()).toBe(true);
    TestBed.resetTestingModule();
    const { service } = setup();
    expect(service.startupDone()).toBe(false);
    await service.start();
    expect(service.startupDone()).toBe(true);
  });

  it('is off by default and does not sync on start', async () => {
    const { service } = setup();
    await service.start();
    expect(service.active).toBe(false);
    expect(service.syncing()).toBe(false);
    expect(service.lastSyncAt()).toBeNull();
  });

  it('refuses to connect without client ID, secret and passphrase', async () => {
    const { service } = setup();
    await service.start();
    await service.save({ clientId: 'id' });
    await service.connect();
    expect(service.problem()).toBe('incomplete');
    expect(service.login()).toBeNull();
  });

  it('connects with a short passphrase and reports it only when a new file is needed', async () => {
    const { fetch } = googleFetch({
      'drive/v3/files?': () => ({ ok: true, status: 200, text: async () => '{"files":[]}' }),
    });
    const { service } = setup(fetch);
    await service.start();
    await service.save({ clientId: 'id', clientSecret: 's', passphrase: 'short' });
    await service.connect();
    expect(service.settings().refreshToken).toBe('refresh-1');
    expect(service.problem()).toBe('passphrase-short');
  });

  it('logs in, stores the refresh token and turns sync on', async () => {
    const { fetch } = googleFetch({
      'drive/v3/files?': () => ({ ok: true, status: 200, text: async () => '{"files":[]}' }),
    });
    const { service, secrets } = setup(fetch);
    await service.start();
    await service.save({ clientId: 'id', clientSecret: 's', passphrase: 'twelve chars!' });
    await service.connect();
    expect(secrets.entries.get('refreshToken')).toBe('refresh-1');
    expect(service.settings().enabled).toBe(true);
    expect(service.login()).toBeNull();
  });

  it('reports a wrong client as a failure and keeps sync off', async () => {
    const { service } = setup(async () => ({
      ok: false,
      status: 401,
      text: async () => '{"error":"invalid_client"}',
    }));
    await service.start();
    await service.save({ clientId: 'id', clientSecret: 's', passphrase: 'twelve chars!' });
    await service.connect();
    expect(service.problem()).toBe('failed');
    expect(service.problemDetail()).toBe('invalid_client');
    expect(service.active).toBe(false);
  });

  it('shows the reason when Drive refuses a request', async () => {
    const { service } = setup(async (url) =>
      url.endsWith('/token')
        ? { ok: true, status: 200, text: async () => '{"access_token":"a","expires_in":3600}' }
        : {
            ok: false,
            status: 403,
            text: async () => '{"error":{"message":"Google Drive API has not been used"}}',
          },
    );
    await service.start();
    await service.save({
      clientId: 'id',
      clientSecret: 's',
      passphrase: 'pw',
      refreshToken: 'r',
    });
    await service.syncNow();
    expect(service.problem()).toBe('failed');
    expect(service.problemDetail()).toBe(
      'Google Drive answered 403: Google Drive API has not been used',
    );
  });

  it('asks to reconnect when Google rejects the refresh token', async () => {
    const { service } = setup(async (url) => ({
      ok: false,
      status: 400,
      text: async () => (url.endsWith('/token') ? '{"error":"invalid_grant"}' : '{}'),
    }));
    await service.start();
    await service.save({
      clientId: 'id',
      clientSecret: 's',
      passphrase: 'pw',
      refreshToken: 'old',
      enabled: true,
    });
    await service.syncNow();
    expect(service.problem()).toBe('reconnect');
  });

  it('disconnect removes the settings and the ledger', async () => {
    const { service, secrets } = setup();
    await service.start();
    await service.save({ clientId: 'id', refreshToken: 'r', enabled: true });
    localStorage.setItem('kakeibo.sync.ledger', '{}');
    await service.disconnect();
    expect(secrets.entries.size).toBe(0);
    expect(localStorage.getItem('kakeibo.sync.ledger')).toBeNull();
    expect(service.active).toBe(false);
  });

  describe('sync after a change', () => {
    async function connected(fetch?: SyncFetch) {
      const ctx = setup(fetch);
      await ctx.service.start();
      await ctx.service.save({
        clientId: 'id',
        clientSecret: 's',
        passphrase: 'pw',
        refreshToken: 'r',
        enabled: true,
      });
      TestBed.tick();
      vi.useFakeTimers();
      const syncNow = vi.spyOn(ctx.service, 'syncNow').mockResolvedValue();
      const edit = () => {
        ctx.store.update((d) => ({ ...d }));
        TestBed.tick();
      };
      return { ...ctx, syncNow, edit };
    }

    it('syncs once, after the quiet time, for several quick changes', async () => {
      const { syncNow, edit } = await connected();
      edit();
      await vi.advanceTimersByTimeAsync(CHANGE_SYNC_DELAY_MS - 1);
      edit();
      await vi.advanceTimersByTimeAsync(CHANGE_SYNC_DELAY_MS - 1);
      expect(syncNow).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(syncNow).toHaveBeenCalledTimes(1);
    });

    it('uploads a waiting change at once when the page is closed', async () => {
      const { syncNow, edit } = await connected();
      edit();
      window.dispatchEvent(new Event('pagehide'));
      expect(syncNow).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(CHANGE_SYNC_DELAY_MS * 2);
      expect(syncNow).toHaveBeenCalledTimes(1);
    });

    it('uploads a waiting change at once when the app is hidden', async () => {
      const { syncNow, edit } = await connected();
      edit();
      const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      hidden.mockRestore();
      expect(syncNow).toHaveBeenCalledTimes(1);
    });

    it('sends nothing on close when every change was already uploaded', async () => {
      const { syncNow, edit } = await connected();
      edit();
      await vi.advanceTimersByTimeAsync(CHANGE_SYNC_DELAY_MS);
      expect(syncNow).toHaveBeenCalledTimes(1);
      window.dispatchEvent(new Event('pagehide'));
      expect(syncNow).toHaveBeenCalledTimes(1);
    });

    it('does nothing while sync is off', async () => {
      const { service, syncNow, edit } = await connected();
      await service.setEnabled(false);
      edit();
      await vi.advanceTimersByTimeAsync(CHANGE_SYNC_DELAY_MS * 2);
      expect(syncNow).not.toHaveBeenCalled();
    });

    it('drops a pending upload when the device disconnects', async () => {
      const { service, syncNow, edit } = await connected();
      edit();
      await service.disconnect();
      await vi.advanceTimersByTimeAsync(CHANGE_SYNC_DELAY_MS * 2);
      expect(syncNow).not.toHaveBeenCalled();
    });

    it('does not sync again for data the sync itself wrote', async () => {
      const { service, store, syncNow } = await connected();
      const merged = { ...store.data() };
      service['adopted'] = merged;
      store.update(() => merged);
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(CHANGE_SYNC_DELAY_MS * 2);
      expect(syncNow).not.toHaveBeenCalled();
    });

    it('runs another sync for a change that came in during a sync', async () => {
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => (release = resolve));
      let driveCalls = 0;
      const { fetch } = googleFetch({
        'drive/v3/files': async () => {
          driveCalls++;
          await gate;
          return { ok: false, status: 500, text: async () => '{}' };
        },
      });
      const { syncNow, edit } = await connected(fetch);
      syncNow.mockRestore();
      edit();
      await vi.advanceTimersByTimeAsync(CHANGE_SYNC_DELAY_MS);
      expect(driveCalls).toBe(1);
      edit();
      await vi.advanceTimersByTimeAsync(CHANGE_SYNC_DELAY_MS);
      expect(driveCalls).toBe(1);
      release();
      await vi.advanceTimersByTimeAsync(CHANGE_SYNC_DELAY_MS);
      expect(driveCalls).toBe(2);
    });
  });
});

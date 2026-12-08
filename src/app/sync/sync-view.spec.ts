import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE, StorageBridge } from '../data/storage';
import { SyncSecrets } from './sync-platform';
import { SyncService } from './sync-service';
import { SyncView } from './sync-view';

function memorySecrets(initial: Record<string, string> = {}): SyncSecrets {
  const entries = new Map(Object.entries(initial));
  return {
    get: async (n) => entries.get(n) ?? null,
    set: async (n, v) => void entries.set(n, v),
    remove: async (n) => void entries.delete(n),
    clear: async () => entries.clear(),
  };
}

async function render(sync: StorageBridge['sync']) {
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: { load: async () => null, save: async () => {}, sync } },
    ],
  });
  const service = TestBed.inject(SyncService);
  await service.start();
  const fixture = TestBed.createComponent(SyncView);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(id: string) => el.querySelector<T>(`[data-testid="${id}"]`);
  return { service, fixture, el, q };
}

const failingFetch = async () => ({ ok: false, status: 500, text: async () => '{}' });

beforeEach(() => localStorage.clear());

describe('SyncView', () => {
  it('says that sync is not available in a browser and offers no fields', async () => {
    const { q } = await render(undefined);
    expect(q('sync-unavailable')).toBeTruthy();
    expect(q('sync-client-id')).toBeNull();
  });

  it('starts switched off, with the switch disabled until Google is connected', async () => {
    const { q } = await render({ secrets: memorySecrets(), fetch: failingFetch });
    const toggle = q<HTMLInputElement>('sync-enabled')!;
    expect(toggle.checked).toBe(false);
    expect(toggle.disabled).toBe(true);
    expect(q('sync-needs-login')).toBeTruthy();
    expect(q('sync-status')!.textContent).toContain('Not connected');
  });

  it('saves what the user types into the connection fields', async () => {
    const { q, service, fixture } = await render({ secrets: memorySecrets(), fetch: failingFetch });
    for (const [id, value] of [
      ['sync-client-id', 'my-id'],
      ['sync-client-secret', 'my-secret'],
      ['sync-passphrase', 'my-pass'],
    ]) {
      const input = q<HTMLInputElement>(id)!;
      input.value = value;
      input.dispatchEvent(new Event('change'));
    }
    await fixture.whenStable();
    expect(service.settings()).toMatchObject({
      clientId: 'my-id',
      clientSecret: 'my-secret',
      passphrase: 'my-pass',
    });
    expect(q<HTMLInputElement>('sync-client-secret')!.type).toBe('password');
  });

  it('shows the problem when connecting without the data', async () => {
    const { q, fixture } = await render({ secrets: memorySecrets(), fetch: failingFetch });
    q('sync-connect')!.click();
    await fixture.whenStable();
    expect(q('sync-problem')!.textContent).toContain('client ID');
  });

  it('shows the code while the login waits for approval, and can cancel it', async () => {
    const pending = async (url: string) => ({
      ok: !url.endsWith('/token'),
      status: url.endsWith('/token') ? 428 : 200,
      text: async () =>
        url.endsWith('/token')
          ? '{"error":"authorization_pending"}'
          : '{"device_code":"d","user_code":"WXYZ-1234","verification_url":"https://www.google.com/device","expires_in":600,"interval":1}',
    });
    const { q, service, fixture } = await render({
      secrets: memorySecrets({ clientId: 'i', clientSecret: 's', passphrase: 'a long passphrase' }),
      fetch: pending,
    });
    void service.connect();
    await new Promise((r) => setTimeout(r, 20));
    fixture.detectChanges();
    expect(q('sync-code')!.textContent).toContain('WXYZ-1234');
    expect(q('sync-url')!.textContent).toContain('google.com/device');
    expect(q<HTMLAnchorElement>('sync-url')!.href).toBe('https://www.google.com/device');
    q('sync-cancel')!.click();
    fixture.detectChanges();
    expect(q('sync-login')).toBeNull();
  });

  it('shows a connected state with the switch on', async () => {
    const { q } = await render({
      secrets: memorySecrets({
        enabled: 'true',
        refreshToken: 'r',
        clientId: 'i',
        clientSecret: 's',
        passphrase: 'p',
      }),
      fetch: failingFetch,
    });
    expect(q<HTMLInputElement>('sync-enabled')!.checked).toBe(true);
    expect(q<HTMLInputElement>('sync-enabled')!.disabled).toBe(false);
    expect(q('sync-status')!.textContent).toContain('Connected');
  });

  it('disconnect clears the fields', async () => {
    const { q, fixture, service } = await render({
      secrets: memorySecrets({ refreshToken: 'r', clientId: 'i' }),
      fetch: failingFetch,
    });
    q('sync-disconnect')!.click();
    await fixture.whenStable();
    expect(service.settings().refreshToken).toBeNull();
    expect(service.settings().clientId).toBe('');
  });

  describe('login with a shell that opens the browser and copies', () => {
    const pending = async (url: string) => ({
      ok: !url.endsWith('/token'),
      status: url.endsWith('/token') ? 428 : 200,
      text: async () =>
        url.endsWith('/token')
          ? '{"error":"authorization_pending"}'
          : '{"device_code":"d","user_code":"WXYZ-1234","verification_url":"https://www.google.com/device","expires_in":600,"interval":1}',
    });

    async function renderLogin(extra: Partial<NonNullable<StorageBridge['sync']>>) {
      const view = await render({
        secrets: memorySecrets({
          clientId: 'i',
          clientSecret: 's',
          passphrase: 'a long passphrase',
        }),
        fetch: pending,
        ...extra,
      });
      void view.service.connect();
      await new Promise((r) => setTimeout(r, 20));
      view.fixture.detectChanges();
      return view;
    }

    it('opens the link through the shell instead of navigating', async () => {
      const openLogin = vi.fn(async () => {});
      const { q, service } = await renderLogin({ openLogin });
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      q('sync-url')!.dispatchEvent(event);
      await new Promise((r) => setTimeout(r, 0));
      expect(event.defaultPrevented).toBe(true);
      expect(openLogin).toHaveBeenCalledWith('https://www.google.com/device');
      service.cancelLogin();
    });

    it('says so when the shell cannot open the browser', async () => {
      const openLogin = vi.fn(async () => {
        throw new Error('no browser');
      });
      const { q, service, fixture } = await renderLogin({ openLogin });
      q('sync-url')!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(q('sync-open-failed')).toBeTruthy();
      service.cancelLogin();
    });

    it('copies the code and says so', async () => {
      const copyText = vi.fn(async () => {});
      const { q, service, fixture } = await renderLogin({ copyText });
      q('sync-copy')!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(copyText).toHaveBeenCalledWith('WXYZ-1234');
      expect(q('sync-copied')).toBeTruthy();
      service.cancelLogin();
    });

    it('says so when the copy fails', async () => {
      const copyText = vi.fn(async () => {
        throw new Error('denied');
      });
      const { q, service, fixture } = await renderLogin({ copyText });
      q('sync-copy')!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(q('sync-copy-failed')).toBeTruthy();
      expect(q('sync-copied')).toBeNull();
      service.cancelLogin();
    });
  });

  it('lists the devices, the replaced records and the clock warning from the saved report', async () => {
    localStorage.setItem(
      'kakeibo.sync.report',
      JSON.stringify({
        devices: [{ id: 'b', name: 'Android b1', at: Date.UTC(2026, 11, 8, 10, 0) }],
        overwritten: [
          {
            key: 'goals:g1',
            kind: 'goals',
            change: 'replaced',
            localAt: 1000,
            remoteAt: 2000,
            label: 'Bike',
          },
        ],
        clockSkew: { deviceName: 'Android b1', ms: 12 * 60_000 },
      }),
    );
    const { q, fixture, service } = await render({ secrets: memorySecrets(), fetch: failingFetch });
    expect(q('sync-devices')!.textContent).toContain('Android b1');
    expect(q('sync-overwritten-count')!.textContent).toContain('1');
    expect(q('sync-overwritten-list')).toBeNull();
    q('sync-overwritten-toggle')!.click();
    fixture.detectChanges();
    expect(q('sync-overwritten-list')!.textContent).toContain('Bike');
    expect(q('sync-clock-warning')!.textContent).toContain('12 minutes ahead');
    q('sync-overwritten-clear')!.click();
    fixture.detectChanges();
    expect(q('sync-overwritten')).toBeNull();
    expect(service.report().overwritten).toEqual([]);
  });

  it('shows no clock warning below the limit', async () => {
    localStorage.setItem(
      'kakeibo.sync.report',
      JSON.stringify({ devices: [], overwritten: [], clockSkew: { deviceName: 'X', ms: 60_000 } }),
    );
    const { q } = await render({ secrets: memorySecrets(), fetch: failingFetch });
    expect(q('sync-clock-warning')).toBeNull();
  });
});

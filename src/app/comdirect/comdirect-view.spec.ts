import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppLock } from '../lock/app-lock';
import { Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import {
  COMDIRECT,
  ComdirectBridge,
  ComdirectCredentials,
  ComdirectLogin,
  ComdirectFetchResult,
  ComdirectResult,
  ComdirectStatus,
} from './comdirect-bridge';
import { ComdirectView } from './comdirect-view';

const ok = (status: ComdirectStatus): ComdirectResult => ({ ok: true, status });

function fakeBridge(initial: ComdirectStatus) {
  const bridge = {
    status: vi.fn(async () => ok(initial)),
    saveCredentials: vi.fn(async (_c: ComdirectCredentials, _m: string) =>
      ok({ state: 'signed-out' }),
    ),
    unlock: vi.fn(async (_password: string) => ok({ state: 'active', sessionExpiresAt: null })),
    clear: vi.fn(async () => ok({ state: 'no-credentials' })),
    startLogin: vi.fn(async (_login: ComdirectLogin) =>
      ok({ state: 'awaiting-tan', challenge: { type: 'sms', hint: 'Enter the SMS TAN' } }),
    ),
    confirmTan: vi.fn(async () => ok({ state: 'active', sessionExpiresAt: null })),
    cancelLogin: vi.fn(async () => ok({ state: 'signed-out' })),
    fetchTransactions: vi.fn(async (_days: number): Promise<ComdirectFetchResult> => ({
      ok: true,
      rows: [],
      balanceCents: null,
    })),
  } satisfies ComdirectBridge;
  return bridge;
}

async function render(bridge: ComdirectBridge | null) {
  TestBed.configureTestingModule({ providers: [{ provide: COMDIRECT, useValue: bridge }] });
  const fixture = TestBed.createComponent(ComdirectView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const q = (id: string) => root.querySelector<HTMLElement>(`[data-testid=${id}]`);
  const type = async (id: string, value: string) => {
    const input = q(id) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const click = async (id: string) => {
    q(id)!.click();
    await fixture.whenStable();
  };
  return { fixture, root, q, type, click };
}

describe('ComdirectView background choice', () => {
  const active: ComdirectStatus = { state: 'active', sessionExpiresAt: null };

  it('hides the choice where the platform cannot run in the background', async () => {
    const { q } = await render(fakeBridge(active));
    expect(q('background')).toBeNull();
  });

  it('asks once, tells the bridge, and then offers a toggle', async () => {
    const setBackground = vi.fn(async (_enabled: boolean) => undefined);
    const bridge = { ...fakeBridge(active), setBackground };
    const { q, click } = await render(bridge);
    expect(q('background-on')).not.toBeNull();
    expect(q('background-toggle')).toBeNull();
    await click('background-on');
    expect(TestBed.inject(Store).comdirectBackground()).toBe(true);
    expect(setBackground).toHaveBeenLastCalledWith(true);
    expect(q('background-on')).toBeNull();
    expect((q('background-toggle') as HTMLInputElement).checked).toBe(true);
  });

  it('turns it off again from the toggle', async () => {
    const setBackground = vi.fn(async (_enabled: boolean) => undefined);
    const { q, click } = await render({ ...fakeBridge(active), setBackground });
    await click('background-on');
    await click('background-toggle');
    expect(TestBed.inject(Store).comdirectBackground()).toBe(false);
  });

  it('keeps the answer "not now" without enabling anything', async () => {
    const setBackground = vi.fn(async (_enabled: boolean) => undefined);
    const { click } = await render({ ...fakeBridge(active), setBackground });
    await click('background-off');
    expect(TestBed.inject(Store).comdirectBackground()).toBe(false);
  });
});

describe('ComdirectView', () => {
  it('explains that the desktop app is needed in a browser', async () => {
    const { q } = await render(null);
    expect(q('unsupported')).not.toBeNull();
  });

  it('shows a notice when no keychain is available', async () => {
    const { q } = await render(fakeBridge({ state: 'keychain-unavailable' }));
    expect(q('keychain-unavailable')).not.toBeNull();
    expect(q('credentials-form')).toBeNull();
  });

  it('saves credentials with the master password and clears the form', async () => {
    const bridge = fakeBridge({ state: 'no-credentials' });
    const { q, type, click } = await render(bridge);
    await type('field-client-id', 'id');
    await type('field-client-secret', 'secret');
    await type('field-master', 'a long master password');
    await type('field-master-repeat', 'a long master password');
    await click('save');
    expect(bridge.saveCredentials).toHaveBeenCalledWith(
      { clientId: 'id', clientSecret: 'secret' },
      'a long master password',
    );
    expect(q('signed-out')).not.toBeNull();
    expect(q('field-username')).not.toBeNull();
  });

  it('does not ask for Zugangsnummer or PIN when saving, only at sign-in', async () => {
    const { q } = await render(fakeBridge({ state: 'no-credentials' }));
    expect(q('field-username')).toBeNull();
    expect(q('field-password')).toBeNull();
  });

  it('refuses differing master passwords without calling the desktop app', async () => {
    const bridge = fakeBridge({ state: 'no-credentials' });
    const { q, type, click } = await render(bridge);
    await type('field-master', 'a long master password');
    await type('field-master-repeat', 'another long password');
    await click('save');
    expect(bridge.saveCredentials).not.toHaveBeenCalled();
    expect(q('error')!.textContent).toContain('differ');
  });

  it('shows the error for a weak master password and keeps the form', async () => {
    const bridge = fakeBridge({ state: 'no-credentials' });
    bridge.saveCredentials.mockResolvedValueOnce({
      ok: false,
      code: 'WEAK_PASSWORD',
      message: 'raw',
    });
    const { q, type, click } = await render(bridge);
    await type('field-client-id', 'id');
    await type('field-master', 'short');
    await type('field-master-repeat', 'short');
    await click('save');
    expect(q('error')!.textContent).toContain('at least 12');
    expect((q('field-client-id') as HTMLInputElement).value).toBe('id');
  });

  it('asks for the master password when locked and syncs once unlocked', async () => {
    const bridge = fakeBridge({ state: 'locked' });
    const { q, type, click } = await render(bridge);
    expect(q('unlock-form')).not.toBeNull();
    expect(bridge.fetchTransactions).not.toHaveBeenCalled();
    await type('field-unlock', 'a long master password');
    await click('unlock');
    expect(bridge.unlock).toHaveBeenCalledWith('a long master password');
    expect(q('active')).not.toBeNull();
    expect(bridge.fetchTransactions).toHaveBeenCalledTimes(1);
  });

  it('keeps the lock screen and shows the error after a wrong master password', async () => {
    const bridge = fakeBridge({ state: 'locked' });
    bridge.unlock.mockResolvedValueOnce({ ok: false, code: 'WRONG_PASSWORD', message: 'raw' });
    const { q, type, click } = await render(bridge);
    await type('field-unlock', 'wrong wrong wrong');
    await click('unlock');
    expect(q('error')!.textContent).toContain('Wrong master password');
    expect(q('unlock-form')).not.toBeNull();
    expect((q('field-unlock') as HTMLInputElement).value).toBe('');
    expect(bridge.fetchTransactions).not.toHaveBeenCalled();
  });

  it('marks the sign-in fields so a password manager can autofill them', async () => {
    const { q } = await render(fakeBridge({ state: 'signed-out' }));
    expect(q('field-username')?.getAttribute('autocomplete')).toBe('username');
    expect(q('field-password')?.getAttribute('autocomplete')).toBe('current-password');
  });

  it('sends Zugangsnummer and PIN with the sign-in and does not keep them', async () => {
    const bridge = fakeBridge({ state: 'signed-out' });
    bridge.startLogin.mockResolvedValueOnce({ ok: false, code: 'LOGIN_FAILED', message: 'x' });
    const { q, type, click } = await render(bridge);
    await type('field-username', '12345678');
    await type('field-password', '123456');
    await click('sign-in');
    expect(bridge.startLogin).toHaveBeenCalledWith({ username: '12345678', password: '123456' });
    expect((q('field-username') as HTMLInputElement).value).toBe('');
    expect((q('field-password') as HTMLInputElement).value).toBe('');
    expect((q('field-password') as HTMLInputElement).type).toBe('password');
  });

  it('never fills password fields from stored data', async () => {
    const { q } = await render(fakeBridge({ state: 'no-credentials' }));
    expect((q('field-client-secret') as HTMLInputElement).value).toBe('');
    expect((q('field-client-secret') as HTMLInputElement).type).toBe('password');
    expect((q('field-master') as HTMLInputElement).type).toBe('password');
  });

  it('runs the TAN approval: sign in, type the TAN, confirm', async () => {
    const bridge = fakeBridge({ state: 'signed-out' });
    const { q, type, click } = await render(bridge);
    await click('sign-in');
    expect(q('tan-hint')!.textContent).toContain('Enter the SMS TAN');
    await type('field-tan', '123456');
    await click('confirm-tan');
    expect(bridge.confirmTan).toHaveBeenCalledWith('123456');
    expect(q('active')).not.toBeNull();
  });

  it('asks only for an approval on a push TAN', async () => {
    const bridge = fakeBridge({ state: 'signed-out' });
    bridge.startLogin.mockResolvedValue(
      ok({ state: 'awaiting-tan', challenge: { type: 'push', hint: 'Approve in the app' } }),
    );
    const { q, click } = await render(bridge);
    await click('sign-in');
    expect(q('tan-hint')!.textContent).toContain('Approve in the app');
    expect(q('field-tan')).toBeNull();
    await click('confirm-tan');
    expect(bridge.confirmTan).toHaveBeenCalledWith('');
  });

  it('tells the user to approve in the other app on a push TAN', async () => {
    const bridge = fakeBridge({
      state: 'awaiting-tan',
      challenge: { type: 'push', hint: 'Approve in the app' },
    });
    const { q } = await render(bridge);
    expect(q('push-note')).not.toBeNull();
  });

  it('omits the master password on the phone and saves without it', async () => {
    const bridge = { ...fakeBridge({ state: 'no-credentials' }), usesMasterPassword: false };
    const { q, type, click } = await render(bridge);
    expect(q('field-master')).toBeNull();
    expect(q('field-master-repeat')).toBeNull();
    await type('field-client-id', 'id');
    await type('field-client-secret', 'secret');
    await click('save');
    expect(bridge.saveCredentials).toHaveBeenCalledWith(
      { clientId: 'id', clientSecret: 'secret' },
      '',
    );
  });

  it('prompts for a new TAN on an expired session and does not retry on its own', async () => {
    const bridge = fakeBridge({ state: 'expired' });
    const { q } = await render(bridge);
    expect(q('expired')).not.toBeNull();
    expect(bridge.startLogin).not.toHaveBeenCalled();
  });

  it('shows the error of a rejected TAN and refreshes the status without retrying', async () => {
    const bridge = fakeBridge({ state: 'signed-out' });
    bridge.confirmTan.mockResolvedValue({
      ok: false,
      code: 'TAN_FAILED',
      message: 'The TAN was not accepted. Start the login again.',
    });
    const { q, type, click } = await render(bridge);
    await click('sign-in');
    await type('field-tan', '000000');
    await click('confirm-tan');
    expect(q('error')!.textContent).toContain('not accepted');
    expect(bridge.confirmTan).toHaveBeenCalledTimes(1);
    expect(bridge.status).toHaveBeenCalledTimes(2);
  });
});

describe('ComdirectView in German', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  it('shows German labels and the German fallback error', async () => {
    const bridge = fakeBridge({ state: 'no-credentials' });
    bridge.saveCredentials.mockRejectedValue(new Error('down'));
    const { q, root, click, fixture } = await render(bridge);
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(root.querySelector('.label')?.textContent).toBe('CLIENT-ID');
    await click('save');
    expect(q('error')!.textContent).toBe('Die Desktop-App hat nicht geantwortet.');
  });

  it('translates an error by code and falls back to the message for unknown codes', async () => {
    const bridge = fakeBridge({ state: 'signed-out' });
    bridge.startLogin.mockResolvedValueOnce({
      ok: false,
      code: 'TAN_FAILED',
      message: 'The TAN was not accepted. Start the login again.',
    });
    const { q, click, fixture } = await render(bridge);
    TestBed.inject(I18n).setLanguage('de');
    await click('sign-in');
    expect(q('error')!.textContent).toBe(
      'Die TAN wurde nicht akzeptiert. Starte die Anmeldung neu.',
    );
    TestBed.inject(I18n).setLanguage('en');
    fixture.detectChanges();
    expect(q('error')!.textContent).toBe('The TAN was not accepted. Start the login again.');
    bridge.startLogin.mockResolvedValueOnce({ ok: false, code: 'NEW_CODE', message: 'Raw text.' });
    await click('sign-in');
    expect(q('error')!.textContent).toBe('Raw text.');
  });

  describe('sync', () => {
    const active: ComdirectStatus = { state: 'active', sessionExpiresAt: null };

    it('offers the window and a sync button on an active session', async () => {
      const bridge = fakeBridge(active);
      const { q, click } = await render(bridge);
      expect((q('window') as HTMLSelectElement).value).toBe('90');
      expect(bridge.fetchTransactions).not.toHaveBeenCalled();
      await click('sync-now');
      expect(bridge.fetchTransactions).toHaveBeenCalledWith(90);
      expect(q('sync-status')?.textContent).toContain('Last synced');
    });

    it('syncs with a changed window right away', async () => {
      const bridge = fakeBridge(active);
      const { q, fixture } = await render(bridge);
      const select = q('window') as HTMLSelectElement;
      select.value = '365';
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      expect(bridge.fetchTransactions).toHaveBeenCalledWith(365);
    });

    it('starts the sync after a fresh sign-in but not when the view opens', async () => {
      const bridge = fakeBridge({ state: 'awaiting-tan', challenge: { type: 'push', hint: 'x' } });
      const { click } = await render(bridge);
      expect(bridge.fetchTransactions).not.toHaveBeenCalled();
      await click('confirm-tan');
      expect(bridge.fetchTransactions).toHaveBeenCalledTimes(1);
    });

    it('shows the image of a photoTAN challenge', async () => {
      const hint = 'data:image/png;base64,QUJD';
      const { q } = await render(
        fakeBridge({ state: 'awaiting-tan', challenge: { type: 'photo', hint } }),
      );
      expect((q('tan-image') as HTMLImageElement).src).toBe(hint);
      expect(q('tan-hint')).toBeNull();
    });

    it('lists deposits and the purchases that need a category', async () => {
      const bridge = fakeBridge(active);
      bridge.fetchTransactions.mockResolvedValue({
        ok: true,
        balanceCents: null,
        rows: [
          {
            reference: 'd1',
            bookingDate: '2026-11-30',
            amountCents: 200000,
            payee: 'Employer',
            purpose: '',
          },
          {
            reference: 'p1',
            bookingDate: '2026-11-30',
            amountCents: -500,
            payee: 'REWE',
            purpose: '',
          },
        ],
      });
      const { q, click } = await render(bridge);
      await click('sync-now');
      expect(q('deposits')?.textContent).toContain('Employer');
      expect(q('need-category')?.textContent).toContain('1 purchases');
    });

    it('lists a purchase that matches an own entry and applies the choice', async () => {
      const bridge = fakeBridge(active);
      bridge.fetchTransactions.mockResolvedValue({
        ok: true,
        balanceCents: null,
        rows: [
          {
            reference: 'r1',
            bookingDate: '2026-11-30',
            amountCents: -500,
            payee: 'REWE',
            purpose: '',
          },
        ],
      });
      const { q, click, fixture } = await render(bridge);
      const store = TestBed.inject(Store);
      store.addCategory({ name: 'Food', icon: 'F', color: '#888888' });
      store.addTransaction({
        amountCents: 500,
        categoryId: store.categories()[0].id,
        date: '2026-11-29',
        note: 'mine',
      });
      await click('sync-now');
      expect(q('conflicts')?.textContent).toContain('mine');
      expect(q('conflicts')?.textContent).toContain('REWE');
      await click('keep-entry');
      await fixture.whenStable();
      expect(q('conflicts')).toBeNull();
      expect(store.transactions()[0].externalId).toBe('r1');
    });

    it('shows the sign-in prompt when a sync finds the session gone', async () => {
      const bridge = fakeBridge(active);
      bridge.fetchTransactions.mockResolvedValue({
        ok: false,
        code: 'SESSION_EXPIRED',
        message: '',
      });
      bridge.status.mockResolvedValueOnce(ok(active)).mockResolvedValue(ok({ state: 'expired' }));
      const { q, click } = await render(bridge);
      await click('sync-now');
      expect(q('expired')).not.toBeNull();
    });

    it('shows a failed fetch as an error', async () => {
      const bridge = fakeBridge(active);
      bridge.fetchTransactions.mockResolvedValue({
        ok: false,
        code: 'SYNC_FAILED',
        message: 'raw',
      });
      const { q, click } = await render(bridge);
      await click('sync-now');
      expect(q('error')?.textContent).toContain('Could not fetch');
    });
  });
});

describe('ComdirectView stored login', () => {
  const withReconnect = (initial: ComdirectStatus) => ({
    ...fakeBridge(initial),
    reconnect: vi.fn(async (_secret?: string) =>
      ok({
        state: 'awaiting-tan',
        challenge: { type: 'push', hint: 'Approve' },
        hasStoredLogin: true,
      } as ComdirectStatus),
    ),
    forgetLogin: vi.fn(async () => ok({ state: 'expired', hasStoredLogin: false })),
  });

  it('offers no remember option where the platform cannot reconnect', async () => {
    const { q } = await render(fakeBridge({ state: 'signed-out' }));
    expect(q('remember')).toBeNull();
  });

  it('leaves remember off by default and sends the choice with the sign-in', async () => {
    const bridge = withReconnect({ state: 'signed-out' });
    const { q, type, click } = await render(bridge);
    expect((q('remember') as HTMLInputElement).checked).toBe(false);
    await type('field-username', '12345678');
    await type('field-password', '123456');
    await click('remember');
    await click('sign-in');
    expect(bridge.startLogin).toHaveBeenCalledWith({
      username: '12345678',
      password: '123456',
      remember: true,
    });
  });

  it('asks for the master password and reconnects without showing the PIN', async () => {
    const bridge = withReconnect({ state: 'expired', hasStoredLogin: true });
    const { root, q, type, click } = await render(bridge);
    expect((q('remember') as HTMLInputElement).checked).toBe(true);
    await type('field-reconnect-master', 'a long master password');
    await click('reconnect-button');
    expect(bridge.reconnect).toHaveBeenCalledWith('a long master password');
    expect(q('tan-form')).not.toBeNull();
    expect(root.textContent).not.toContain('123456');
  });

  it('hides the reconnect block when nothing is stored, and forgets on request', async () => {
    const none = await render(withReconnect({ state: 'expired', hasStoredLogin: false }));
    expect(none.q('reconnect')).toBeNull();
    TestBed.resetTestingModule();
    const bridge = withReconnect({ state: 'expired', hasStoredLogin: true });
    const { q, click } = await render(bridge);
    await click('forget-login');
    expect(bridge.forgetLogin).toHaveBeenCalledOnce();
    expect(q('reconnect')).toBeNull();
  });
});

describe('ComdirectView reconnect on the phone', () => {
  const expired: ComdirectStatus = { state: 'expired', hasStoredLogin: true };

  function phoneBridge() {
    const reconnect = vi.fn(async (_secret?: string) =>
      ok({
        state: 'awaiting-tan',
        challenge: { type: 'push', hint: 'Approve' },
        hasStoredLogin: true,
      } as ComdirectStatus),
    );
    return {
      ...fakeBridge(expired),
      usesMasterPassword: false,
      reconnect,
      forgetLogin: vi.fn(async () => ok({ state: 'expired', hasStoredLogin: false })),
    };
  }

  function lockWith(biometric: boolean, passwordResult: 'ok' | 'wrong' | 'wait' = 'ok') {
    return {
      options: signal({ biometric, timeoutMs: 0 }),
      lockoutUntil: signal(0),
      confirmBiometric: vi.fn(async (_reason: string) => true),
      confirmPassword: vi.fn(async (_password: string) => passwordResult),
    };
  }

  const provide = (lock: ReturnType<typeof lockWith>) =>
    TestBed.overrideProvider(AppLock, { useValue: lock });

  it('asks for the fingerprint when the user chose it for the app lock', async () => {
    const lock = lockWith(true);
    provide(lock);
    const bridge = phoneBridge();
    const { q, click } = await render(bridge);
    expect(q('field-reconnect-master')).toBeNull();
    await click('reconnect-button');
    expect(lock.confirmBiometric).toHaveBeenCalledOnce();
    expect(bridge.reconnect).toHaveBeenCalledWith(undefined);
  });

  it('does not reconnect when the fingerprint check fails', async () => {
    const lock = lockWith(true);
    lock.confirmBiometric.mockResolvedValue(false);
    provide(lock);
    const bridge = phoneBridge();
    const { click } = await render(bridge);
    await click('reconnect-button');
    expect(bridge.reconnect).not.toHaveBeenCalled();
  });

  it('falls back to the app lock password without biometrics', async () => {
    const lock = lockWith(false);
    provide(lock);
    const bridge = phoneBridge();
    const { type, click } = await render(bridge);
    await type('field-reconnect-master', 'app-password-1');
    await click('reconnect-button');
    expect(lock.confirmPassword).toHaveBeenCalledWith('app-password-1');
    expect(lock.confirmBiometric).not.toHaveBeenCalled();
    expect(bridge.reconnect).toHaveBeenCalledOnce();
  });

  it('does not reconnect with a wrong app lock password', async () => {
    const lock = lockWith(false, 'wrong');
    provide(lock);
    const bridge = phoneBridge();
    const { type, click } = await render(bridge);
    await type('field-reconnect-master', 'nope-nope-nope');
    await click('reconnect-button');
    expect(bridge.reconnect).not.toHaveBeenCalled();
  });
});

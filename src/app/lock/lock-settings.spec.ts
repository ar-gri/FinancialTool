import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Biometrics } from '../platform/native-biometric';
import { APP_LOCK_DEPS, AppLock } from './app-lock';
import { LockSettings } from './lock-settings';
import { LockOptions, LockVault } from './lock-vault';

@Component({ imports: [LockSettings], template: '<app-lock-settings />' })
class Host {}

async function start(opts: { biometrics?: Biometrics | null; vault?: LockVault | null } = {}) {
  let password = 'long-enough';
  let options: LockOptions = { biometric: false, timeoutMs: 0 };
  const vault: LockVault | null =
    opts.vault === undefined
      ? {
          load: async () => options,
          create: async () => {},
          verify: async (p) => p === password,
          changePassword: async (old, next) =>
            old === password ? ((password = next), true) : false,
          loadAttempts: async () => ({ failed: 0, until: 0 }),
          saveAttempts: async () => {},
          saveOptions: async (o) => {
            options = o;
          },
        }
      : opts.vault;
  TestBed.configureTestingModule({
    providers: [
      {
        provide: APP_LOCK_DEPS,
        useValue: { vault, biometrics: opts.biometrics ?? null, now: () => Date.now() },
      },
    ],
  });
  const lock = TestBed.inject(AppLock);
  await lock.init();
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(id: string) => el.querySelector<T>(`[data-testid="${id}"]`);
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const click = async (id: string) => {
    q(id)!.click();
    await settle();
  };
  return { lock, q, click, settle, saved: () => options, password: () => password };
}

const PASSED: Biometrics = { isAvailable: async () => true, verify: async () => true };
const FAILED: Biometrics = { isAvailable: async () => true, verify: async () => false };

describe('LockSettings', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('is not shown where the app has no lock', async () => {
    const t = await start({ vault: null });
    expect(t.q('lock-settings-open')).toBeNull();
  });

  it('changes the lock interval', async () => {
    const t = await start();
    await t.click('lock-settings-open');
    await t.click('lock-settings-timeout-300000');
    expect(t.saved().timeoutMs).toBe(300_000);
    expect(t.lock.options().timeoutMs).toBe(300_000);
  });

  it('switches biometrics on only after a passed prompt', async () => {
    const failed = await start({ biometrics: FAILED });
    await failed.click('lock-settings-open');
    await failed.click('lock-settings-biometric');
    expect(failed.saved().biometric).toBe(false);
    expect(failed.q('lock-settings-message')).not.toBeNull();
    TestBed.resetTestingModule();

    const passed = await start({ biometrics: PASSED });
    await passed.click('lock-settings-open');
    await passed.click('lock-settings-biometric');
    expect(passed.saved().biometric).toBe(true);
  });

  it('disables the biometric option on a phone without biometrics', async () => {
    const t = await start({ biometrics: null });
    await t.click('lock-settings-open');
    expect(t.q<HTMLInputElement>('lock-settings-biometric')!.disabled).toBe(true);
  });

  it('changes the password only with the current one', async () => {
    const t = await start();
    await t.click('lock-settings-open');
    const set = (id: string, value: string) => (t.q<HTMLInputElement>(id)!.value = value);

    set('lock-settings-current', 'wrong-one');
    set('lock-settings-next', 'brand-new-pass');
    await t.click('lock-settings-save');
    expect(t.password()).toBe('long-enough');
    expect(t.q('lock-settings-message')!.getAttribute('role')).toBe('alert');

    set('lock-settings-current', 'long-enough');
    await t.click('lock-settings-save');
    expect(t.password()).toBe('brand-new-pass');
    expect(t.q('lock-settings-message')!.getAttribute('role')).toBe('status');
  });
});

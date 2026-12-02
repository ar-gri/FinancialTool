import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Biometrics } from '../platform/native-biometric';
import { APP_LOCK_DEPS, AppLock } from './app-lock';
import { LockScreen } from './lock-screen';
import { LockOptions, LockVault } from './lock-vault';

function fakeVault(password: string | null, saved: LockOptions | null) {
  let current = password;
  let options = saved;
  const created: { password: string; options: LockOptions }[] = [];
  const vault: LockVault = {
    load: async () => (current === null ? null : options),
    create: async (p, o) => {
      current = p;
      options = o;
      created.push({ password: p, options: o });
    },
    verify: async (p) => p === current,
    changePassword: async () => false,
    loadAttempts: async () => ({ failed: 0, until: 0 }),
    saveAttempts: async () => {},
    saveOptions: async (o) => {
      options = o;
    },
  };
  return { vault, created };
}

@Component({ imports: [LockScreen], template: '<app-lock-screen />' })
class Host {}

async function start(opts: {
  password?: string | null;
  saved?: LockOptions | null;
  biometrics?: Biometrics | null;
}) {
  const { vault, created } = fakeVault(opts.password ?? null, opts.saved ?? null);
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
  const fixture: ComponentFixture<Host> = TestBed.createComponent(Host);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(id: string) => el.querySelector<T>(`[data-testid="${id}"]`);
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const type = (id: string, value: string) => {
    q<HTMLInputElement>(id)!.value = value;
  };
  const click = async (id: string) => {
    q<HTMLElement>(id)!.click();
    await settle();
  };
  return { lock, fixture, q, type, click, settle, created };
}

const PASSED: Biometrics = { isAvailable: async () => true, verify: async () => true };
const FAILED: Biometrics = { isAvailable: async () => true, verify: async () => false };

describe('LockScreen', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('shows nothing when the app has no lock', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: APP_LOCK_DEPS, useValue: { vault: null, biometrics: null, now: Date.now } },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="lock-screen"]')).toBeNull();
  });

  it('refuses a short password and a mismatch, then offers the interval when there are no biometrics', async () => {
    const t = await start({});
    t.type('lock-new', 'abc');
    t.type('lock-repeat', 'abc');
    await t.click('lock-continue');
    expect(t.q('lock-message')!.textContent).toContain('6');

    t.type('lock-new', 'long-enough');
    t.type('lock-repeat', 'long-enougX');
    await t.click('lock-continue');
    expect(t.q('lock-message')!.textContent).toMatch(/match|überein/);

    t.type('lock-new', 'long-enough');
    t.type('lock-repeat', 'long-enough');
    await t.click('lock-continue');
    expect(t.q('lock-biometric-yes')).toBeNull();
    expect(t.q('lock-finish')).not.toBeNull();
  });

  it('walks through password, biometrics and interval and then opens the app', async () => {
    const t = await start({ biometrics: PASSED });
    t.type('lock-new', 'long-enough');
    t.type('lock-repeat', 'long-enough');
    await t.click('lock-continue');
    await t.click('lock-biometric-yes');
    t.q<HTMLInputElement>('lock-timeout-300000')!.click();
    await t.settle();
    await t.click('lock-finish');
    expect(t.created).toEqual([
      { password: 'long-enough', options: { biometric: true, timeoutMs: 300_000 } },
    ]);
    expect(t.q('lock-screen')).toBeNull();
  });

  it('keeps biometrics off by default and when the prompt fails', async () => {
    const t = await start({ biometrics: FAILED });
    t.type('lock-new', 'long-enough');
    t.type('lock-repeat', 'long-enough');
    await t.click('lock-continue');
    await t.click('lock-biometric-yes');
    expect(t.q('lock-message')).not.toBeNull();
    await t.click('lock-biometric-no');
    await t.click('lock-finish');
    expect(t.created[0].options).toEqual({ biometric: false, timeoutMs: 0 });
  });

  it('unlocks with the right password and reports a wrong one', async () => {
    const t = await start({ password: 'long-enough', saved: { biometric: false, timeoutMs: 0 } });
    t.type('lock-password', 'wrong-pass');
    await t.click('lock-unlock');
    expect(t.q('lock-message')!.textContent).toMatch(/Wrong|Falsches/);
    expect(t.q('lock-screen')).not.toBeNull();

    t.type('lock-password', 'long-enough');
    await t.click('lock-unlock');
    expect(t.q('lock-screen')).toBeNull();
  });

  it('prompts for biometrics when it locks and unlocks on success', async () => {
    const t = await start({
      password: 'long-enough',
      saved: { biometric: true, timeoutMs: 0 },
      biometrics: PASSED,
    });
    await new Promise((resolve) => setTimeout(resolve));
    await t.settle();
    expect(t.q('lock-screen')).toBeNull();
  });

  it('keeps the password form when the biometric prompt is cancelled', async () => {
    const t = await start({
      password: 'long-enough',
      saved: { biometric: true, timeoutMs: 0 },
      biometrics: FAILED,
    });
    await t.settle();
    expect(t.q('lock-screen')).not.toBeNull();
    expect(t.q('lock-biometric')).not.toBeNull();
    expect(t.q('lock-password')).not.toBeNull();
  });

  it('stays closed with an explanation when the saved lock is unreadable', async () => {
    const { vault } = fakeVault(null, null);
    vault.load = () => Promise.reject(new Error('bad'));
    TestBed.configureTestingModule({
      providers: [{ provide: APP_LOCK_DEPS, useValue: { vault, biometrics: null, now: Date.now } }],
    });
    await TestBed.inject(AppLock).init();
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="lock-error"]')).not.toBeNull();
  });
});

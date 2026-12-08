import { TestBed } from '@angular/core/testing';
import { Biometrics } from '../platform/native-biometric';
import { APP_LOCK_DEPS, AppLock, LOCKOUT_MS, lockoutAfter, MAX_FAILED_ATTEMPTS } from './app-lock';
import { LockOptions, LockRecordError, LockVault } from './lock-vault';

function fakeVault(password: string | null = null, saved: LockOptions | null = null) {
  let current = password;
  let options = saved;
  let attempts = { failed: 0, until: 0 };
  const vault: LockVault = {
    load: async () => (current === null ? null : options),
    create: async (p, o) => {
      current = p;
      options = o;
    },
    verify: async (p) => p === current,
    changePassword: async (old, next) => (old === current ? ((current = next), true) : false),
    loadAttempts: async () => attempts,
    saveAttempts: async (a) => {
      attempts = a;
    },
    saveOptions: async (o) => {
      options = o;
    },
  };
  return vault;
}

function setup(opts: {
  vault?: LockVault | null;
  biometrics?: Partial<Biometrics> | null;
  clock?: { t: number };
}) {
  const clock = opts.clock ?? { t: 1_000_000 };
  const biometrics =
    opts.biometrics === null
      ? null
      : { isAvailable: async () => true, verify: async () => true, ...opts.biometrics };
  TestBed.configureTestingModule({
    providers: [
      {
        provide: APP_LOCK_DEPS,
        useValue: {
          vault: opts.vault === undefined ? fakeVault() : opts.vault,
          biometrics,
          now: () => clock.t,
        },
      },
    ],
  });
  return { lock: TestBed.inject(AppLock), clock };
}

const SAVED: LockOptions = { biometric: false, timeoutMs: 60_000 };

describe('AppLock', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('is off without a vault, so desktop and browser never see a lock', async () => {
    const { lock } = setup({ vault: null });
    await lock.init();
    expect(lock.state()).toBe('off');
    expect(lock.blocked()).toBe(false);
  });

  it('asks for a password on first start and unlocks after it is set', async () => {
    const { lock } = setup({});
    expect(lock.blocked()).toBe(true);
    await lock.init();
    expect(lock.state()).toBe('setup');
    expect(await lock.setup('short', SAVED)).toBe(false);
    expect(lock.state()).toBe('setup');
    expect(await lock.setup('long-enough', SAVED)).toBe(true);
    expect(lock.state()).toBe('unlocked');
    expect(lock.options()).toEqual(SAVED);
  });

  it('starts locked once a password exists and opens only for the right one', async () => {
    const { lock } = setup({ vault: fakeVault('long-enough', SAVED) });
    await lock.init();
    expect(lock.state()).toBe('locked');
    expect(await lock.unlockWithPassword('nope-nope')).toBe('wrong');
    expect(lock.state()).toBe('locked');
    expect(await lock.unlockWithPassword('long-enough')).toBe('ok');
    expect(lock.state()).toBe('unlocked');
  });

  it('re-checks the password while unlocked and shares the attempt counter', async () => {
    const { lock, clock } = setup({ vault: fakeVault('long-enough', SAVED) });
    await lock.init();
    expect(await lock.confirmPassword('long-enough')).toBe('wrong');
    await lock.unlockWithPassword('long-enough');
    expect(await lock.confirmPassword('long-enough')).toBe('ok');
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) await lock.confirmPassword('wrong-one');
    expect(await lock.confirmPassword('long-enough')).toBe('wait');
    clock.t += LOCKOUT_MS;
    expect(await lock.confirmPassword('long-enough')).toBe('ok');
    expect(lock.state()).toBe('unlocked');
  });

  it('stays closed when the saved lock cannot be read', async () => {
    const vault = fakeVault();
    vault.load = () => Promise.reject(new LockRecordError('bad'));
    const { lock } = setup({ vault });
    await lock.init();
    expect(lock.state()).toBe('error');
    expect(lock.blocked()).toBe(true);
  });

  it('refuses attempts for 30 s after five wrong passwords, then accepts again', async () => {
    const { lock, clock } = setup({ vault: fakeVault('long-enough', SAVED) });
    await lock.init();
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) await lock.unlockWithPassword('wrong-one');
    expect(await lock.unlockWithPassword('long-enough')).toBe('wait');
    clock.t += LOCKOUT_MS;
    expect(await lock.unlockWithPassword('long-enough')).toBe('ok');
  });

  it('serializes parallel wrong passwords so none slips past the lockout', async () => {
    const vault = fakeVault('long-enough', SAVED);
    let running = 0;
    let overlap = 0;
    const verify = vault.verify;
    vault.verify = async (p) => {
      overlap = Math.max(overlap, ++running);
      await new Promise((r) => setTimeout(r));
      running--;
      return verify(p);
    };
    const { lock } = setup({ vault });
    await lock.init();
    for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) await lock.unlockWithPassword('wrong-one');
    const results = await Promise.all([
      lock.unlockWithPassword('wrong-one'),
      lock.unlockWithPassword('wrong-two'),
    ]);
    expect(results).toEqual(['wrong', 'wait']);
    expect(overlap).toBe(1);
  });

  it('keeps the count and the wait after the app is restarted', async () => {
    const vault = fakeVault('long-enough', SAVED);
    const clock = { t: 1_000_000 };
    const first = setup({ vault, clock });
    await first.lock.init();
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) await first.lock.unlockWithPassword('wrong-one');
    TestBed.resetTestingModule();

    const second = setup({ vault, clock });
    await second.lock.init();
    expect(await second.lock.unlockWithPassword('long-enough')).toBe('wait');
    clock.t += LOCKOUT_MS;
    // The count survived too, so one more wrong password waits twice as long.
    expect(await second.lock.unlockWithPassword('wrong-one')).toBe('wrong');
    clock.t += LOCKOUT_MS;
    expect(await second.lock.unlockWithPassword('long-enough')).toBe('wait');
    clock.t += LOCKOUT_MS;
    expect(await second.lock.unlockWithPassword('long-enough')).toBe('ok');
  });

  it('doubles the wait with each further wrong password up to 15 minutes', () => {
    expect(lockoutAfter(MAX_FAILED_ATTEMPTS - 1)).toBe(0);
    expect(lockoutAfter(MAX_FAILED_ATTEMPTS)).toBe(30_000);
    expect(lockoutAfter(MAX_FAILED_ATTEMPTS + 1)).toBe(60_000);
    expect(lockoutAfter(MAX_FAILED_ATTEMPTS + 50)).toBe(900_000);
  });

  it('counts failures across attempts and resets the count on success', async () => {
    const { lock } = setup({ vault: fakeVault('long-enough', SAVED) });
    await lock.init();
    for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) await lock.unlockWithPassword('wrong-one');
    expect(await lock.unlockWithPassword('long-enough')).toBe('ok');
    lock.state.set('locked');
    for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) await lock.unlockWithPassword('wrong-one');
    expect(await lock.unlockWithPassword('long-enough')).toBe('ok');
  });

  describe('biometrics', () => {
    const BIO: LockOptions = { biometric: true, timeoutMs: 0 };

    it('unlocks with a passed prompt and stays locked when it fails', async () => {
      let pass = false;
      const { lock } = setup({
        vault: fakeVault('long-enough', BIO),
        biometrics: { verify: async () => pass },
      });
      await lock.init();
      expect(await lock.unlockWithBiometric('Unlock')).toBe(false);
      expect(lock.state()).toBe('locked');
      pass = true;
      expect(await lock.unlockWithBiometric('Unlock')).toBe(true);
      expect(lock.state()).toBe('unlocked');
    });

    it('does not prompt when the user never switched biometrics on', async () => {
      const verify = vi.fn(async () => true);
      const { lock } = setup({ vault: fakeVault('long-enough', SAVED), biometrics: { verify } });
      await lock.init();
      expect(await lock.unlockWithBiometric('Unlock')).toBe(false);
      expect(verify).not.toHaveBeenCalled();
    });

    it('reports availability and handles a phone without biometrics', async () => {
      const a = setup({ biometrics: { isAvailable: async () => false } });
      await a.lock.init();
      expect(a.lock.biometricAvailable()).toBe(false);
      TestBed.resetTestingModule();
      const b = setup({ biometrics: null });
      await b.lock.init();
      expect(b.lock.biometricAvailable()).toBe(false);
      expect(await b.lock.confirmBiometric('x')).toBe(false);
    });

    it('ignores the visibility events the system prompt causes', async () => {
      let lock!: AppLock;
      const made = setup({
        vault: fakeVault('long-enough', BIO),
        biometrics: {
          verify: async () => {
            lock.leftForeground();
            lock.returnedToForeground();
            return true;
          },
        },
      });
      lock = made.lock;
      await lock.init();
      expect(await lock.unlockWithBiometric('Unlock')).toBe(true);
      lock.returnedToForeground();
      expect(lock.state()).toBe('unlocked');
    });
  });

  describe('locking again', () => {
    async function unlocked(timeoutMs: LockOptions['timeoutMs']) {
      const made = setup({ vault: fakeVault('long-enough', { biometric: false, timeoutMs }) });
      await made.lock.init();
      await made.lock.unlockWithPassword('long-enough');
      return made;
    }

    it('locks at once when the app leaves the foreground with "every time"', async () => {
      const { lock } = await unlocked(0);
      lock.leftForeground();
      expect(lock.state()).toBe('locked');
    });

    it('stays open for a short absence and locks after the interval', async () => {
      const { lock, clock } = await unlocked(60_000);
      lock.leftForeground();
      expect(lock.state()).toBe('unlocked');
      clock.t += 59_999;
      lock.returnedToForeground();
      expect(lock.state()).toBe('unlocked');

      lock.leftForeground();
      clock.t += 60_000;
      lock.returnedToForeground();
      expect(lock.state()).toBe('locked');
    });

    it('locks when the clock was set back while away', async () => {
      const { lock, clock } = await unlocked(900_000);
      lock.leftForeground();
      clock.t -= 1;
      lock.returnedToForeground();
      expect(lock.state()).toBe('locked');
    });

    it('applies a changed interval to the next absence', async () => {
      const { lock, clock } = await unlocked(900_000);
      await lock.updateOptions({ biometric: false, timeoutMs: 60_000 });
      lock.leftForeground();
      clock.t += 60_000;
      lock.returnedToForeground();
      expect(lock.state()).toBe('locked');
    });
  });

  it('changes the password only with the current one and a long enough new one', async () => {
    const { lock } = setup({ vault: fakeVault('long-enough', SAVED) });
    await lock.init();
    expect(await lock.changePassword('wrong-one', 'brand-new-pass')).toBe(false);
    expect(await lock.changePassword('long-enough', 'short')).toBe(false);
    expect(await lock.changePassword('long-enough', 'brand-new-pass')).toBe(true);
    expect(await lock.unlockWithPassword('brand-new-pass')).toBe('ok');
  });
});

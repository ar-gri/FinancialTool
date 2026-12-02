import { SecureStoragePlugin } from '../platform/keystore-secrets';
import { createLockVault, LockRecordError } from './lock-vault';

function fakePlugin(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  const plugin: SecureStoragePlugin = {
    get: async ({ key }) => {
      if (!items.has(key)) throw new Error('missing');
      return { value: items.get(key)! };
    },
    set: async ({ key, value }) => void items.set(key, value),
    remove: async ({ key }) => void items.delete(key),
    keys: async () => ({ value: [...items.keys()] }),
  };
  return { plugin, items };
}

const OPTIONS = { biometric: false, timeoutMs: 0 } as const;

describe('lock vault', () => {
  it('has no options before a password is set', async () => {
    expect(await createLockVault(fakePlugin().plugin, 10).load()).toBeNull();
  });

  it('accepts the right password and rejects a wrong one', async () => {
    const vault = createLockVault(fakePlugin().plugin, 10);
    await vault.create('correct horse', OPTIONS);
    expect(await vault.verify('correct horse')).toBe(true);
    expect(await vault.verify('correct hors')).toBe(false);
    expect(await vault.verify('')).toBe(false);
  });

  it('does not store the password in plain text and salts each record', async () => {
    const a = fakePlugin();
    await createLockVault(a.plugin, 10).create('secret-pass', OPTIONS);
    const b = fakePlugin();
    await createLockVault(b.plugin, 10).create('secret-pass', OPTIONS);
    expect(a.items.get('applock.record')).not.toContain('secret-pass');
    expect(JSON.parse(a.items.get('applock.record')!).hash).not.toBe(
      JSON.parse(b.items.get('applock.record')!).hash,
    );
  });

  it('keeps and updates the options', async () => {
    const vault = createLockVault(fakePlugin().plugin, 10);
    await vault.create('secret-pass', { biometric: true, timeoutMs: 300_000 });
    expect(await vault.load()).toEqual({ biometric: true, timeoutMs: 300_000 });
    await vault.saveOptions({ biometric: false, timeoutMs: 60_000 });
    expect(await vault.load()).toEqual({ biometric: false, timeoutMs: 60_000 });
    expect(await vault.verify('secret-pass')).toBe(true);
  });

  it('changes the password only with the current one and keeps the options', async () => {
    const vault = createLockVault(fakePlugin().plugin, 10);
    await vault.create('old-password', { biometric: true, timeoutMs: 60_000 });
    expect(await vault.changePassword('wrong-one', 'new-password')).toBe(false);
    expect(await vault.verify('old-password')).toBe(true);
    expect(await vault.changePassword('old-password', 'new-password')).toBe(true);
    expect(await vault.verify('old-password')).toBe(false);
    expect(await vault.verify('new-password')).toBe(true);
    expect(await vault.load()).toEqual({ biometric: true, timeoutMs: 60_000 });
  });

  it('fails instead of reporting "no lock" when the record is unreadable', async () => {
    for (const bad of ['not json', '{"version":2}', '{"version":1,"salt":1}']) {
      const vault = createLockVault(fakePlugin({ 'applock.record': bad }).plugin, 10);
      await expect(vault.load()).rejects.toBeInstanceOf(LockRecordError);
      await expect(vault.verify('x')).rejects.toBeInstanceOf(LockRecordError);
    }
  });

  it('keeps the attempt counter and treats an unreadable one as a full wait', async () => {
    const { plugin, items } = fakePlugin();
    const vault = createLockVault(plugin, 10);
    expect(await vault.loadAttempts()).toEqual({ failed: 0, until: 0 });
    await vault.saveAttempts({ failed: 6, until: 123 });
    expect(await vault.loadAttempts()).toEqual({ failed: 6, until: 123 });
    items.set('applock.attempts', 'garbage');
    expect((await vault.loadAttempts()).until).toBeGreaterThan(Date.now());
  });
});

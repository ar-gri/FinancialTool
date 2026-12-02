import { describe, expect, it } from 'vitest';
import {
  deriveKey,
  newSalt,
  open,
  openSnapshot,
  seal,
  sealSnapshot,
  WrongPassphraseError,
} from './sync-crypto';

describe('sync crypto', () => {
  it('opens what it sealed', async () => {
    const sync = await deriveKey('correct horse', newSalt());
    const bytes = new Uint8Array([1, 2, 3, 250]);
    expect(await open(sync, await seal(sync, bytes))).toEqual(bytes);
  });

  it('uses a new IV each time', async () => {
    const sync = await deriveKey('pw', newSalt());
    const bytes = new Uint8Array([1]);
    expect(await seal(sync, bytes)).not.toBe(await seal(sync, bytes));
  });

  it('round-trips a snapshot through the passphrase and the stored salt', async () => {
    const sync = await deriveKey('pw', newSalt());
    const text = await sealSnapshot(sync, '{"a":"ä€"}');
    expect(text).not.toContain('ä');
    const opened = await openSnapshot('pw', text);
    expect(opened.json).toBe('{"a":"ä€"}');
    expect(await open(opened.sync, await seal(sync, new Uint8Array([9])))).toEqual(
      new Uint8Array([9]),
    );
  });

  it('rejects a wrong passphrase', async () => {
    const text = await sealSnapshot(await deriveKey('right', newSalt()), '{}');
    await expect(openSnapshot('wrong', text)).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it('rejects changed data', async () => {
    const sync = await deriveKey('pw', newSalt());
    const sealed = await seal(sync, new Uint8Array([1, 2, 3]));
    const broken = sealed.slice(0, -4) + (sealed.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    await expect(open(sync, broken)).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it('rejects a file that is not a snapshot', async () => {
    await expect(openSnapshot('pw', 'nope')).rejects.toThrow('known format');
  });
});

import { describe, expect, it } from 'vitest';
import {
  deriveKey,
  ITERATIONS,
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

  it('writes the iteration count into new files', async () => {
    const text = await sealSnapshot(await deriveKey('pw', newSalt()), '{}');
    const envelope = JSON.parse(text);
    expect(envelope.v).toBe(2);
    expect(envelope.iterations).toBeGreaterThanOrEqual(600_000);
    expect(envelope.iterations).toBe(ITERATIONS);
  });

  it('opens a v1 file, which has no count and used 250,000 rounds', async () => {
    const salt = newSalt();
    const old = await deriveKey('pw', salt, 250_000);
    const { v, ...rest } = JSON.parse(await sealSnapshot(old, '{"a":1}'));
    const text = JSON.stringify({ ...rest, v: 1, iterations: undefined });
    expect(v).toBe(2);
    const opened = await openSnapshot('pw', text);
    expect(opened.json).toBe('{"a":1}');
    expect(opened.sync.iterations).toBe(250_000);
  });

  it('opens a v2 file with the stored count', async () => {
    const text = await sealSnapshot(await deriveKey('pw', newSalt(), 300_000), '{}');
    expect((await openSnapshot('pw', text)).sync.iterations).toBe(300_000);
  });

  it('rejects a v2 file with a missing or absurd count', async () => {
    const envelope = JSON.parse(await sealSnapshot(await deriveKey('pw', newSalt()), '{}'));
    for (const iterations of [undefined, 0, 1.5, 1e12]) {
      const text = JSON.stringify({ ...envelope, iterations });
      await expect(openSnapshot('pw', text)).rejects.toThrow('known format');
    }
  });
});

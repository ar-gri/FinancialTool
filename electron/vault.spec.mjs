import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { newSalt, deriveKey, encrypt, decrypt, isValidKdf, KDF } = createRequire(import.meta.url)(
  './vault.js',
);

describe('deriveKey', () => {
  it('gives the same 32-byte key for the same password and salt', async () => {
    const salt = newSalt();
    const a = await deriveKey('correct horse battery', salt);
    const b = await deriveKey('correct horse battery', salt);
    expect(a).toHaveLength(32);
    expect(a.equals(b)).toBe(true);
  });

  it('gives other keys for another password or salt', async () => {
    const salt = newSalt();
    const base = await deriveKey('password-one-1234', salt);
    expect((await deriveKey('password-one-1235', salt)).equals(base)).toBe(false);
    expect((await deriveKey('password-one-1234', newSalt())).equals(base)).toBe(false);
  });

  it('treats composed and decomposed umlauts as the same password', async () => {
    const salt = newSalt();
    const composed = await deriveKey('Grün-passwort-12', salt);
    const decomposed = await deriveKey('Grün-passwort-12', salt);
    expect(composed.equals(decomposed)).toBe(true);
  });

  it('finishes in a time a user accepts at every start', async () => {
    const started = performance.now();
    await deriveKey('timing-check-password', newSalt());
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('key derivation parameters', () => {
  it('derives other keys for other parameters and uses the ones it is given', async () => {
    const salt = newSalt();
    const fast = { ...KDF, N: 2 ** 14 };
    const a = await deriveKey('parameter-check-1', salt, fast);
    const b = await deriveKey('parameter-check-1', salt);
    expect(a.equals(b)).toBe(false);
    expect((await deriveKey('parameter-check-1', salt, fast)).equals(a)).toBe(true);
  });

  it('accepts the defaults and rejects values outside the bounds', async () => {
    expect(isValidKdf(KDF)).toBe(true);
    for (const bad of [
      undefined,
      { ...KDF, algorithm: 'argon2' },
      { ...KDF, N: 2 ** 20 },
      { ...KDF, N: 2 ** 13 },
      { ...KDF, N: 100_000 },
      { ...KDF, r: 64 },
      { ...KDF, p: 0 },
      { ...KDF, N: '131072' },
    ]) {
      expect(isValidKdf(bad)).toBe(false);
    }
    await expect(deriveKey('x'.repeat(12), newSalt(), { ...KDF, N: 2 ** 20 })).rejects.toThrow(
      /Unsupported/,
    );
  });
});

describe('encrypt and decrypt', () => {
  const key = Buffer.alloc(32, 7);

  it('round-trips text, including an empty string and non-ASCII', () => {
    for (const text of ['', 'secret', '{"pin":"ä€"}']) {
      expect(decrypt(key, encrypt(key, text))).toBe(text);
    }
  });

  it('uses a fresh nonce, so equal text gives different ciphertext', () => {
    expect(encrypt(key, 'same')).not.toBe(encrypt(key, 'same'));
  });

  it('does not contain the plain text', () => {
    expect(Buffer.from(encrypt(key, 'visible-secret'), 'base64').toString('utf8')).not.toContain(
      'visible-secret',
    );
  });

  it('rejects a wrong key', () => {
    expect(() => decrypt(Buffer.alloc(32, 8), encrypt(key, 'x'))).toThrow();
  });

  it('rejects changed ciphertext and truncated data', () => {
    const data = Buffer.from(encrypt(key, 'payload'), 'base64');
    data[data.length - 1] ^= 1;
    expect(() => decrypt(key, data.toString('base64'))).toThrow();
    expect(() => decrypt(key, 'AAAA')).toThrow();
  });
});

describe('additional authenticated data', () => {
  const key = Buffer.alloc(32, 7);

  it('decrypts only with the same data', () => {
    const sealed = encrypt(key, 'secret', 'entry:a');
    expect(decrypt(key, sealed, 'entry:a')).toBe('secret');
    expect(() => decrypt(key, sealed, 'entry:b')).toThrow();
    expect(() => decrypt(key, sealed)).toThrow();
  });

  it('keeps data without additional data readable without it', () => {
    const sealed = encrypt(key, 'secret');
    expect(decrypt(key, sealed)).toBe('secret');
    expect(() => decrypt(key, sealed, 'entry:a')).toThrow();
  });
});

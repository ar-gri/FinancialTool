const crypto = require('node:crypto');

/**
 * scrypt cost for new vaults: about 128 MB of memory. The parameters are written to the vault
 * file, so a later change of these defaults does not lock out existing vaults.
 */
const KDF = { algorithm: 'scrypt', N: 2 ** 17, r: 8, p: 1 };
const KEY_LENGTH = 32;

/** Bounds for parameters read from a file, so a damaged or hostile file cannot demand gigabytes. */
function isValidKdf(kdf) {
  return (
    kdf?.algorithm === 'scrypt' &&
    Number.isInteger(kdf.N) &&
    kdf.N >= 2 ** 14 &&
    kdf.N <= 2 ** 18 &&
    (kdf.N & (kdf.N - 1)) === 0 &&
    Number.isInteger(kdf.r) &&
    kdf.r >= 1 &&
    kdf.r <= 16 &&
    Number.isInteger(kdf.p) &&
    kdf.p >= 1 &&
    kdf.p <= 4
  );
}

const SALT_BYTES = 16;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

const newSalt = () => crypto.randomBytes(SALT_BYTES);

/**
 * Derives the encryption key from the master password. The call runs on the thread pool, so
 * the main process stays responsive. NFKC makes the same typed password map to one key on
 * every platform and keyboard layout.
 */
function deriveKey(password, salt, kdf = KDF) {
  if (!isValidKdf(kdf)) return Promise.reject(new Error('Unsupported key derivation parameters'));
  return new Promise((resolve, reject) => {
    const { N, r, p } = kdf;
    // scrypt needs 128 * N * r bytes; Node's default limit is 32 MB.
    const maxmem = 129 * N * r + 1024 * 1024;
    crypto.scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, { N, r, p, maxmem }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

/**
 * AES-256-GCM with a fresh random nonce; the result is base64 of nonce, tag and ciphertext.
 * `aad` is authenticated but not stored: it ties the ciphertext to its purpose (the entry
 * name), so two ciphertexts cannot be swapped and still decrypt.
 */
function encrypt(key, plaintext, aad) {
  const nonce = crypto.randomBytes(NONCE_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  if (aad !== undefined) cipher.setAAD(Buffer.from(aad, 'utf8'));
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64');
}

/** Throws when the key or `aad` is wrong or the data was changed: GCM authenticates both. */
function decrypt(key, encoded, aad) {
  const data = Buffer.from(encoded, 'base64');
  if (data.length < NONCE_BYTES + TAG_BYTES) throw new Error('Vault data is too short');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(0, NONCE_BYTES));
  decipher.setAuthTag(data.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES));
  if (aad !== undefined) decipher.setAAD(Buffer.from(aad, 'utf8'));
  return Buffer.concat([
    decipher.update(data.subarray(NONCE_BYTES + TAG_BYTES)),
    decipher.final(),
  ]).toString('utf8');
}

module.exports = { newSalt, deriveKey, encrypt, decrypt, isValidKdf, KDF };

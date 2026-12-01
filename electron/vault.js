const crypto = require('node:crypto');

/** scrypt cost: about 128 MB of memory, so `maxmem` must be raised above Node's 32 MB default. */
const KDF = { N: 2 ** 17, r: 8, p: 1, keyLength: 32, maxmem: 256 * 1024 * 1024 };
const SALT_BYTES = 16;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

const newSalt = () => crypto.randomBytes(SALT_BYTES);

/**
 * Derives the encryption key from the master password. The call runs on the thread pool, so
 * the main process stays responsive. NFKC makes the same typed password map to one key on
 * every platform and keyboard layout.
 */
function deriveKey(password, salt) {
  return new Promise((resolve, reject) => {
    const { N, r, p, keyLength, maxmem } = KDF;
    crypto.scrypt(password.normalize('NFKC'), salt, keyLength, { N, r, p, maxmem }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

/** AES-256-GCM with a fresh random nonce; the result is base64 of nonce, tag and ciphertext. */
function encrypt(key, plaintext) {
  const nonce = crypto.randomBytes(NONCE_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64');
}

/** Throws when the key is wrong or the data was changed: GCM authenticates the ciphertext. */
function decrypt(key, encoded) {
  const data = Buffer.from(encoded, 'base64');
  if (data.length < NONCE_BYTES + TAG_BYTES) throw new Error('Vault data is too short');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(0, NONCE_BYTES));
  decipher.setAuthTag(data.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES));
  return Buffer.concat([
    decipher.update(data.subarray(NONCE_BYTES + TAG_BYTES)),
    decipher.final(),
  ]).toString('utf8');
}

module.exports = { newSalt, deriveKey, encrypt, decrypt, KDF };

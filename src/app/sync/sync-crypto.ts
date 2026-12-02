import { fromBase64, toBase64 } from '../data/transfer-file';

/** PBKDF2 rounds for new files; the app lock uses the same count. */
export const ITERATIONS = 600_000;
/** Files written before the count was stored in the envelope (v1) used this count. */
const LEGACY_ITERATIONS = 250_000;
/** Upper bound for a count read from Drive, so a broken file cannot stall the device. */
const MAX_ITERATIONS = 10_000_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

/** The passphrase does not open the sync file. */
export class WrongPassphraseError extends Error {
  constructor() {
    super('Wrong sync passphrase');
    this.name = 'WrongPassphraseError';
  }
}

export interface SyncKey {
  key: CryptoKey;
  salt: Uint8Array;
  iterations: number;
}

/**
 * What is written to Drive: the salt and PBKDF2 count in the clear, the sealed content as base64.
 * Version 1 has no count and always means 250,000.
 */
interface Envelope {
  v: 1 | 2;
  salt: string;
  iterations?: number;
  data: string;
}

export function newSalt(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(SALT_BYTES));
}

/** AES-256-GCM key from the passphrase (PBKDF2-SHA256). Slow on purpose: derive it once per sync. */
export async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number = ITERATIONS,
): Promise<SyncKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  return { key, salt, iterations };
}

/** Encrypts bytes with a fresh IV; the result is base64 of IV followed by ciphertext. */
export async function seal(sync: SyncKey, bytes: Uint8Array): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, sync.key, bytes as BufferSource),
  );
  const out = new Uint8Array(IV_BYTES + sealed.length);
  out.set(iv);
  out.set(sealed, IV_BYTES);
  return toBase64(out);
}

/** Reverses `seal`; throws `WrongPassphraseError` when the key does not fit or the data was changed. */
export async function open(sync: SyncKey, text: string): Promise<Uint8Array> {
  try {
    const bytes = fromBase64(text.trim());
    const iv = bytes.slice(0, IV_BYTES);
    const sealed = bytes.slice(IV_BYTES);
    return new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, sync.key, sealed as BufferSource),
    );
  } catch {
    throw new WrongPassphraseError();
  }
}

export async function sealSnapshot(sync: SyncKey, json: string): Promise<string> {
  const envelope: Envelope = {
    v: 2,
    salt: toBase64(sync.salt),
    iterations: sync.iterations,
    data: await seal(sync, new TextEncoder().encode(json)),
  };
  return JSON.stringify(envelope);
}

/** Opens a snapshot written by `sealSnapshot` and returns its text and the key, for receipts. */
export async function openSnapshot(
  passphrase: string,
  text: string,
): Promise<{ json: string; sync: SyncKey }> {
  let envelope: Envelope;
  try {
    envelope = JSON.parse(text);
    if ((envelope.v !== 1 && envelope.v !== 2) || typeof envelope.salt !== 'string') {
      throw new Error();
    }
  } catch {
    throw new Error('The sync file in Drive is not in a known format');
  }
  const iterations = envelope.v === 1 ? LEGACY_ITERATIONS : envelope.iterations;
  if (!Number.isInteger(iterations) || iterations! < 1 || iterations! > MAX_ITERATIONS) {
    throw new Error('The sync file in Drive is not in a known format');
  }
  const sync = await deriveKey(passphrase, fromBase64(envelope.salt), iterations);
  const bytes = await open(sync, envelope.data);
  return { json: new TextDecoder().decode(bytes), sync };
}

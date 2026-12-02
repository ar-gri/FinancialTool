import { SecureStoragePlugin } from '../platform/keystore-secrets';

/** How long the app may stay in the background before it locks again; 0 locks at once. */
export const LOCK_TIMEOUTS_MS = [0, 60_000, 300_000, 900_000] as const;
export type LockTimeoutMs = (typeof LOCK_TIMEOUTS_MS)[number];

export const MIN_PASSWORD_LENGTH = 6;

/** The lock options the user can change after the password is set. */
export interface LockOptions {
  biometric: boolean;
  timeoutMs: LockTimeoutMs;
}

/** Thrown when a record exists but cannot be read; the lock must not fall back to "no lock". */
export class LockRecordError extends Error {}

/**
 * The password and lock options on the phone. Everything sits under one Keystore key with the
 * prefix `applock.`; the app reset clears only `comdirect.`, so a reset keeps the lock.
 */
export interface LockVault {
  /** The saved options, or null when no password has been set yet. */
  load(): Promise<LockOptions | null>;
  create(password: string, options: LockOptions): Promise<void>;
  verify(password: string): Promise<boolean>;
  /** False, without a change, when `current` is wrong. */
  changePassword(current: string, next: string): Promise<boolean>;
  saveOptions(options: LockOptions): Promise<void>;
  /** Wrong-password count and the time until which attempts are refused; survives a restart. */
  loadAttempts(): Promise<LockAttempts>;
  saveAttempts(attempts: LockAttempts): Promise<void>;
}

export interface LockAttempts {
  failed: number;
  /** Epoch ms; 0 when attempts are allowed. */
  until: number;
}

const KEY = 'applock.record';
const ATTEMPTS_KEY = 'applock.attempts';
const VERSION = 1;
/** PBKDF2 rounds; the OWASP minimum for SHA-256. Tests pass a smaller number. */
export const DEFAULT_ITERATIONS = 600_000;

interface StoredLock {
  version: number;
  salt: string;
  hash: string;
  iterations: number;
  biometric: boolean;
  timeoutMs: LockTimeoutMs;
}

export function createLockVault(
  plugin: SecureStoragePlugin,
  iterations: number = DEFAULT_ITERATIONS,
): LockVault {
  async function read(): Promise<StoredLock | null> {
    // The plugin rejects for a missing key, so check the list first.
    const { value: keys } = await plugin.keys();
    if (!keys.includes(KEY)) return null;
    try {
      const data = JSON.parse((await plugin.get({ key: KEY })).value);
      if (
        data?.version === VERSION &&
        typeof data.salt === 'string' &&
        typeof data.hash === 'string' &&
        Number.isInteger(data.iterations) &&
        typeof data.biometric === 'boolean' &&
        (LOCK_TIMEOUTS_MS as readonly number[]).includes(data.timeoutMs)
      ) {
        return data as StoredLock;
      }
    } catch {
      // handled below
    }
    throw new LockRecordError('The saved lock data cannot be read');
  }

  const write = (record: StoredLock) => plugin.set({ key: KEY, value: JSON.stringify(record) });

  async function create(password: string, options: LockOptions): Promise<void> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    await write({
      version: VERSION,
      salt: toBase64(salt),
      hash: toBase64(await derive(password, salt, iterations)),
      iterations,
      ...options,
    });
  }

  async function matches(record: StoredLock, password: string): Promise<boolean> {
    const actual = await derive(password, fromBase64(record.salt), record.iterations);
    const expected = fromBase64(record.hash);
    // Compare every byte so the time does not reveal where the first difference is.
    let diff = actual.length ^ expected.length;
    for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ (expected[i] ?? 0);
    return diff === 0;
  }

  return {
    async load() {
      const record = await read();
      return record && { biometric: record.biometric, timeoutMs: record.timeoutMs };
    },
    create,
    async verify(password) {
      const record = await read();
      return !!record && (await matches(record, password));
    },
    async changePassword(current, next) {
      const record = await read();
      if (!record || !(await matches(record, current))) return false;
      await create(next, { biometric: record.biometric, timeoutMs: record.timeoutMs });
      return true;
    },
    async loadAttempts() {
      const { value: keys } = await plugin.keys();
      if (!keys.includes(ATTEMPTS_KEY)) return { failed: 0, until: 0 };
      try {
        const data = JSON.parse((await plugin.get({ key: ATTEMPTS_KEY })).value);
        if (Number.isInteger(data?.failed) && Number.isFinite(data?.until)) {
          return { failed: data.failed, until: data.until };
        }
      } catch {
        // handled below
      }
      // An unreadable counter must not hand out free attempts: start a full wait.
      return { failed: 1_000, until: Number.MAX_SAFE_INTEGER };
    },
    async saveAttempts(attempts) {
      await plugin.set({ key: ATTEMPTS_KEY, value: JSON.stringify(attempts) });
    },
    async saveOptions(options) {
      const record = await read();
      if (!record) throw new LockRecordError('No password is set');
      await write({ ...record, ...options });
    },
  };
}

async function derive(password: string, salt: Uint8Array, rounds: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds },
    key,
    256,
  );
  return new Uint8Array(bits);
}

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

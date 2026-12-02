import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { createAppReset } = createRequire(import.meta.url)('./app-reset.js');

function part(name, calls, fail) {
  return {
    clear: async () => {
      calls.push(name);
      if (fail) throw new Error(`${name} failed`);
    },
  };
}

describe('app reset', () => {
  it('clears the login first, then the data file, then the receipts', async () => {
    const calls = [];
    await createAppReset({
      session: part('session', calls),
      storage: part('storage', calls),
      receipts: part('receipts', calls),
    })();
    expect(calls).toEqual(['session', 'storage', 'receipts']);
  });

  it('still clears the rest when one part fails, then reports the failure', async () => {
    const calls = [];
    const reset = createAppReset({
      session: part('session', calls, true),
      storage: part('storage', calls),
      receipts: part('receipts', calls),
    });
    await expect(reset()).rejects.toThrow('session failed');
    expect(calls).toEqual(['session', 'storage', 'receipts']);
  });

  it('also clears the sync settings when given', async () => {
    const calls = [];
    await createAppReset({
      session: part('session', calls),
      storage: part('storage', calls),
      receipts: part('receipts', calls),
      sync: part('sync', calls),
    })();
    expect(calls).toEqual(['session', 'storage', 'receipts', 'sync']);
  });
});

import { nativeBiometrics } from './native-biometric';

function windowWith(nativePromise: (p: string, m: string, o: object) => Promise<unknown>) {
  return { Capacitor: { nativePromise } };
}

describe('nativeBiometrics', () => {
  it('is null without a Capacitor shell', () => {
    expect(nativeBiometrics({})).toBeNull();
  });

  it('reports availability from the plugin and treats an error as unavailable', async () => {
    const calls: unknown[][] = [];
    const ok = nativeBiometrics(
      windowWith(async (p, m, o) => (calls.push([p, m, o]), { isAvailable: true })),
    )!;
    expect(await ok.isAvailable()).toBe(true);
    expect(calls[0]).toEqual(['NativeBiometric', 'isAvailable', { useFallback: false }]);

    const broken = nativeBiometrics(windowWith(() => Promise.reject(new Error('x'))))!;
    expect(await broken.isAvailable()).toBe(false);
    const no = nativeBiometrics(windowWith(async () => ({ isAvailable: false })))!;
    expect(await no.isAvailable()).toBe(false);
  });

  it('verifies true on success and false when the prompt rejects', async () => {
    const calls: unknown[][] = [];
    const ok = nativeBiometrics(windowWith(async (p, m, o) => void calls.push([p, m, o])))!;
    expect(await ok.verify('Unlock')).toBe(true);
    expect(calls[0][1]).toBe('verifyIdentity');
    expect(calls[0][2]).toMatchObject({ reason: 'Unlock' });

    const cancelled = nativeBiometrics(windowWith(() => Promise.reject(new Error('cancel'))))!;
    expect(await cancelled.verify('Unlock')).toBe(false);
  });
});

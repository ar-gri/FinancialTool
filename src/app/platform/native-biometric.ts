/** What the app lock needs from the phone's biometric sensor. */
export interface Biometrics {
  /** True when the phone has biometrics set up that the app can use. */
  isAvailable(): Promise<boolean>;
  /** Shows the system prompt; true when the user passed it, false when they cancelled or failed. */
  verify(reason: string): Promise<boolean>;
}

interface CapacitorGlobal {
  nativePromise?: (plugin: string, method: string, options: object) => Promise<unknown>;
}

/**
 * `@capgo/capacitor-native-biometric` through `Capacitor.nativePromise`, as the other platform
 * modules do. The package is installed in `mobile/` only. `verifyIdentity` rejects on cancel and
 * on failure, so every rejection counts as "not verified".
 */
export function nativeBiometrics(win: object): Biometrics | null {
  const capacitor = (win as { Capacitor?: CapacitorGlobal }).Capacitor;
  const call = capacitor?.nativePromise;
  if (!call) return null;
  const plugin = (name: string, options: object = {}) =>
    call.call(capacitor, 'NativeBiometric', name, options);
  return {
    async isAvailable() {
      try {
        const result = (await plugin('isAvailable', { useFallback: false })) as {
          isAvailable?: boolean;
        };
        return result?.isAvailable === true;
      } catch {
        return false;
      }
    },
    async verify(reason) {
      try {
        await plugin('verifyIdentity', { reason, title: reason, useFallback: false });
        return true;
      } catch {
        return false;
      }
    },
  };
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isHapticTarget,
  momentHaptic,
  setHapticsEnabled,
  successHaptic,
  tapHaptic,
} from './haptics';

describe('haptics', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    setHapticsEnabled(true);
    document.body.innerHTML = '';
  });

  it('does nothing where the device cannot vibrate', () => {
    vi.stubGlobal('navigator', {});
    expect(() => tapHaptic()).not.toThrow();
  });

  it('ticks on a tap and pulses twice on success', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    tapHaptic();
    successHaptic();
    expect(vibrate.mock.calls[0][0]).toBeLessThan(20);
    expect(Array.isArray(vibrate.mock.calls[1][0])).toBe(true);
  });

  it('stays silent when the user prefers reduced motion', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    tapHaptic();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('ticks for enabled controls only', () => {
    document.body.innerHTML =
      '<button id="on"><span id="inner"></span></button><button id="off" disabled></button><p id="text"></p>';
    const get = (id: string) => document.getElementById(id);
    expect(isHapticTarget(get('on'))).toBe(true);
    expect(isHapticTarget(get('inner'))).toBe(true);
    expect(isHapticTarget(get('off'))).toBe(false);
    expect(isHapticTarget(get('text'))).toBe(false);
    expect(isHapticTarget(null)).toBe(false);
  });

  it('gives each game moment its own pattern', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    for (const m of ['level-up', 'quest', 'boss-defeated', 'boss-escaped', 'item'] as const) {
      momentHaptic(m);
    }
    const patterns = vibrate.mock.calls.map((c) => JSON.stringify(c[0]));
    expect(new Set(patterns).size).toBe(5);
  });

  it('is silent while the switch is off', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    setHapticsEnabled(false);
    tapHaptic();
    momentHaptic('quest');
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('plays through the native plugin in the Android shell', () => {
    vi.useFakeTimers();
    const nativePromise = vi.fn().mockResolvedValue(undefined);
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    vi.stubGlobal('Capacitor', { nativePromise });
    momentHaptic('quest'); // [40, 80, 15]
    vi.advanceTimersByTime(200);
    expect(nativePromise.mock.calls).toEqual([
      ['Haptics', 'vibrate', { duration: 40 }],
      ['Haptics', 'vibrate', { duration: 15 }],
    ]);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('falls back to the web API when the native plugin fails', async () => {
    vi.useFakeTimers();
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    vi.stubGlobal('Capacitor', { nativePromise: vi.fn().mockRejectedValue(new Error('x')) });
    tapHaptic();
    await vi.advanceTimersByTimeAsync(10);
    expect(vibrate).toHaveBeenCalledWith([8]);
  });

  it('stays silent natively when the user prefers reduced motion', () => {
    vi.useFakeTimers();
    const nativePromise = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('Capacitor', { nativePromise });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    tapHaptic();
    vi.advanceTimersByTime(50);
    expect(nativePromise).not.toHaveBeenCalled();
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { isHapticTarget, successHaptic, tapHaptic } from './haptics';

describe('haptics', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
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
});

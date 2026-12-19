import { afterEach, describe, expect, it, vi } from 'vitest';
import { playSound, setSoundEnabled } from './sounds';

function fakeAudio() {
  const osc = () => ({
    type: '',
    frequency: { value: 0 },
    connect: (n: unknown) => n,
    start: vi.fn(),
    stop: vi.fn(),
  });
  const gain = () => ({
    gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
    connect: (n: unknown) => n,
  });
  const createOscillator = vi.fn(osc);
  class Ctx {
    currentTime = 0;
    destination = {};
    resume = vi.fn();
    createOscillator = createOscillator;
    createGain = gain;
  }
  vi.stubGlobal('AudioContext', Ctx);
  return createOscillator;
}

describe('sounds', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setSoundEnabled(false);
  });

  it('is silent by default', () => {
    const create = fakeAudio();
    playSound('saved');
    expect(create).not.toHaveBeenCalled();
  });

  it('plays one note for saved and more for the bigger moments', () => {
    const create = fakeAudio();
    setSoundEnabled(true);
    playSound('saved');
    expect(create).toHaveBeenCalledTimes(1);
    playSound('level-up');
    playSound('boss-defeated');
    expect(create).toHaveBeenCalledTimes(1 + 3 + 4);
  });

  it('stays silent in the background', () => {
    const create = fakeAudio();
    setSoundEnabled(true);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    playSound('saved');
    expect(create).not.toHaveBeenCalled();
  });
});

/** The three reward sounds. */
export type SoundName = 'saved' | 'level-up' | 'boss-defeated';

/** One note: pitch in Hz, start offset and length in seconds. */
interface Note {
  hz: number;
  at: number;
  len: number;
}

/** Peak gain of every note: quiet on purpose. */
const VOLUME = 0.08;

/** The sounds are synthesized (no audio files, no dependency): a few soft sine notes each. */
const SOUNDS: Record<SoundName, Note[]> = {
  /** A single soft blip. */
  saved: [{ hz: 880, at: 0, len: 0.12 }],
  /** A rising three-note arpeggio (C5, E5, G5). */
  'level-up': [
    { hz: 523, at: 0, len: 0.14 },
    { hz: 659, at: 0.12, len: 0.14 },
    { hz: 784, at: 0.24, len: 0.28 },
  ],
  /** A short fanfare with a held final note (G4, C5, E5, G5). */
  'boss-defeated': [
    { hz: 392, at: 0, len: 0.14 },
    { hz: 523, at: 0.14, len: 0.14 },
    { hz: 659, at: 0.28, len: 0.14 },
    { hz: 784, at: 0.42, len: 0.5 },
  ],
};

interface AudioSessionLike {
  type: string;
}

let enabled = false;
let context: AudioContext | null = null;

/** The settings switch: sound is off until the user turns it on. */
export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

function audioContext(): AudioContext | null {
  if (context) return context;
  const g = globalThis as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) return null;
  try {
    // "ambient" makes iOS follow the silent switch and mix with other audio. Android has no such
    // switch: its media volume is the control.
    const session = (navigator as { audioSession?: AudioSessionLike }).audioSession;
    if (session) session.type = 'ambient';
    context = new Ctor();
  } catch {
    return null;
  }
  return context;
}

/**
 * Plays a reward sound. Does nothing when the setting is off, while the app is in the background
 * or where Web Audio is missing.
 */
export function playSound(name: SoundName): void {
  if (!enabled) return;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  const ctx = audioContext();
  if (!ctx) return;
  try {
    void ctx.resume?.();
    const start = ctx.currentTime;
    for (const note of SOUNDS[name]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const from = start + note.at;
      const to = from + note.len;
      osc.type = 'sine';
      osc.frequency.value = note.hz;
      gain.gain.setValueAtTime(0, from);
      gain.gain.linearRampToValueAtTime(VOLUME, from + 0.015);
      gain.gain.linearRampToValueAtTime(0, to);
      osc.connect(gain).connect(ctx.destination);
      osc.start(from);
      osc.stop(to + 0.02);
    }
  } catch {
    // A sound is never worth an error.
  }
}

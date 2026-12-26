import type { ChordSpan } from '../course/chart';
import { midiToFreq } from '../music';
import { lowPass } from './dsp';
import { chordTones } from './strum';

/**
 * Everything rhythmic the app plays is rendered here as plain samples.
 *
 * Clicks and shaker live entirely above TICK_FLOOR, and the detector only
 * listens below LISTEN_CEILING, so they cannot reach it even through loud
 * speakers. The pitched band is removed by the echo canceller instead.
 */
export const LISTEN_CEILING = 5000;
export const TICK_FLOOR = 6600;

const CHORDS: Record<string, { bass: number; pad: number[] }> = {
  C: { bass: 36, pad: [43, 48, 52] },
  G: { bass: 43, pad: [43, 47, 50] },
  Am: { bass: 45, pad: [45, 48, 52] },
  D7: { bass: 38, pad: [42, 48, 50] },
  E7: { bass: 40, pad: [44, 47, 50] },
};

/** Any other chord: root in the bass, the rest close together in the middle. */
function voicing(chord: string) {
  if (CHORDS[chord]) return CHORDS[chord];
  const tones = chordTones(chord);
  // The fifth is the note a seventh chord can best do without.
  const pad = tones.filter((_, i) => tones.length < 4 || i !== 2).map((t) => 42 + ((t + 6) % 12));
  return { bass: 36 + tones[0]!, pad: pad.sort((a, b) => a - b) };
}

function noise(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s / 2147483647) * 2 - 1;
  };
}

/** A bright tick, like a closed hi-hat, with nothing left below TICK_FLOOR. */
export function renderTick(sampleRate: number, { decay, seed, peak }: { decay: number; seed: number; peak: number }) {
  const h = lowPass(TICK_FLOOR + 500, 1000, sampleRate);
  const mid = (h.length - 1) / 2;
  const n = Math.floor(sampleRate * decay * 6);
  const raw = new Float32Array(n + h.length);
  const rand = noise(seed);
  const attack = 0.0012 * sampleRate;
  for (let i = 0; i < n; i++) raw[i] = rand() * Math.min(1, i / attack) * Math.exp(-i / (decay * sampleRate));
  const out = new Float32Array(raw.length);
  let top = 1e-9;
  for (let i = 0; i < out.length; i++) {
    let low = 0;
    for (let k = 0; k < h.length; k++) if (i - k >= 0) low += h[k]! * raw[i - k]!;
    out[i] = (i >= mid ? raw[i - mid]! : 0) - low;
    top = Math.max(top, Math.abs(out[i]!));
  }
  for (let i = 0; i < out.length; i++) out[i]! *= peak / top;
  return out;
}

export const renderClick = (sampleRate: number, accent: boolean) =>
  renderTick(sampleRate, accent ? { decay: 0.018, seed: 5, peak: 0.95 } : { decay: 0.009, seed: 11, peak: 0.6 });

/** Pad, bass and shaker for a whole chart in one go. In a shuffle the shaker limps along with the upstrokes. */
export function renderBand(chords: ChordSpan[], secondsPerBeat: number, sampleRate: number, meter = 4, shuffle = false): Float32Array {
  const beats = chords.reduce((sum, c) => sum + c.beats, 0);
  const out = new Float32Array(Math.ceil((beats * secondsPerBeat + 0.8) * sampleRate));
  for (const span of chords) {
    const voice = voicing(span.chord);
    const at = span.beat * secondsPerBeat;
    addPad(out, voice.pad, at, span.beats * secondsPerBeat, sampleRate);
    // Two bass notes per bar, or one in a waltz.
    const every = meter === 4 ? 2 : 3;
    for (let b = 0; b < span.beats; b += every) {
      addBass(out, voice.bass, at + b * secondsPerBeat, Math.min(every, span.beats - b) * secondsPerBeat, sampleRate);
    }
  }
  const shake = renderTick(sampleRate, { decay: 0.014, seed: 23, peak: 1 });
  // In 6/8 the beats are already eighths.
  for (let b = 0; b < beats; b += meter === 6 ? 1 : 0.5) {
    const strong = meter === 4 ? b % 2 === 1 : meter === 6 ? b % 6 === 3 : b % 3 !== 0;
    const level = b % 1 ? 0.07 : strong ? 0.17 : 0.1;
    const o = Math.floor((shuffle && b % 1 ? b + 1 / 6 : b) * secondsPerBeat * sampleRate);
    for (let i = 0; i < shake.length && o + i < out.length; i++) out[o + i]! += shake[i]! * level;
  }
  return out;
}

function addPad(out: Float32Array, notes: number[], at: number, length: number, rate: number) {
  const start = Math.floor(at * rate);
  const total = Math.min(out.length - start, Math.floor((length + 0.6) * rate));
  const swell = Math.min(0.3, length * 0.4) * rate;
  const release = length * rate;
  const steps = notes.flatMap((m) => [-6, 5].map((cents) => midiToFreq(m + cents / 100) / rate));
  const phases = steps.map((_, i) => (i * 0.37) % 1);
  const k = 1 - Math.exp((-2 * Math.PI * 620) / rate);
  let a = 0;
  let b = 0;
  for (let i = 0; i < total; i++) {
    let saw = 0;
    for (let v = 0; v < steps.length; v++) {
      phases[v] = (phases[v]! + steps[v]!) % 1;
      saw += phases[v]! * 2 - 1;
    }
    a += k * (saw - a);
    b += k * (a - b);
    const env = Math.min(1, i / swell) * (i > release ? Math.exp(-(i - release) / (0.12 * rate)) : 1);
    out[start + i]! += b * env * 0.06;
  }
}

function addBass(out: Float32Array, midi: number, at: number, length: number, rate: number) {
  const start = Math.floor(at * rate);
  const total = Math.min(out.length - start, Math.floor(length * rate));
  const step = midiToFreq(midi) / rate;
  for (let i = 0; i < total; i++) {
    const phase = (i * step) % 1;
    const triangle = 1 - 4 * Math.abs(phase - 0.5);
    const t = i / total;
    const env = Math.min(1, i / (0.02 * rate)) * 0.34 * 0.24 ** t * Math.min(1, (1 - t) * 10);
    out[start + i]! += triangle * env;
  }
}

/** A soft brushed chord that covers the whole listening range: used to learn the room. */
export function renderSoundCheck(sampleRate: number): Float32Array {
  const out = new Float32Array(Math.floor(sampleRate * 1.7));
  const rand = noise(77);
  const h = lowPass(LISTEN_CEILING, 1200, sampleRate);
  const raw = new Float32Array(out.length);
  for (let i = 0; i < raw.length; i++) {
    const t = i / sampleRate;
    raw[i] = rand() * 0.16 * Math.min(1, t / 0.15) * Math.min(1, (1.6 - t) / 0.35) * (0.65 + 0.35 * Math.sin(2 * Math.PI * 2.5 * t));
    if (t > 1.6) raw[i] = 0;
  }
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    for (let k = 0; k < h.length; k++) if (i - k >= 0) v += h[k]! * raw[i - k]!;
    out[i] = v;
  }
  return out;
}

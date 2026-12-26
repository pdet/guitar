import { midiToFreq } from '../music';

/**
 * Recognises strummed chords.
 *
 * Six strings at once overlap so much that single pitches cannot be read off. Instead the
 * spectrum is explained as a mix of plausible notes, each with its overtones (non-negative
 * least squares). What remains is how strongly each of the twelve note names is present.
 */
const LOW = 38;
const HIGH = 79;
const TOP = 98;
const NOTES = HIGH - LOW + 1;
const BINS = TOP - LOW + 1;
const OVERTONES = [1, 0.75, 0.55, 0.4, 0.3, 0.22, 0.16];
/** The tones that `noteColours` measures. */
export const CHORD_TONES = Array.from({ length: BINS }, (_, b) => midiToFreq(LOW + b));

/** How much a tone `df` Hz away from the measured frequency still shows (Hann window of `seconds`). */
function spill(df: number, seconds: number) {
  const x = Math.abs(df) * seconds;
  if (x < 1e-6) return 1;
  if (Math.abs(x - 1) < 1e-6) return 0.5;
  return x > 4 ? 0 : Math.abs(Math.sin(Math.PI * x) / (Math.PI * x * (1 - x * x)));
}

/** How strongly one note shows in the bins where it shows at all. */
interface Template {
  bins: number[];
  levels: Float64Array;
}

const templates = new Map<number, Template[]>();
function templatesFor(seconds: number) {
  const key = Math.round(seconds * 200);
  let t = templates.get(key);
  if (!t) {
    t = Array.from({ length: NOTES }, (_, n) => {
      const f0 = midiToFreq(LOW + n);
      const row = new Float64Array(BINS);
      for (let b = 0; b < BINS; b++) {
        const f = midiToFreq(LOW + b);
        OVERTONES.forEach((level, h) => {
          row[b]! += level * spill(f0 * (h + 1) - f, seconds);
        });
      }
      const size = Math.sqrt(row.reduce((s, v) => s + v * v, 0));
      const bins = [...row.keys()].filter((b) => row[b]! > 0);
      return { bins, levels: Float64Array.from(bins, (b) => row[b]! / size) };
    });
    templates.set(key, t);
  }
  return t;
}

/** Strength of the twelve note names (C first), the strongest being 1. `level(freq)` measures the sound. */
export function noteColours(level: (freq: number) => number, seconds: number): number[] {
  const t = templatesFor(seconds);
  const heard = Float64Array.from(CHORD_TONES, (f) => Math.sqrt(level(f)));
  const mix = new Float64Array(NOTES).fill(0.1);
  const want = t.map(({ bins, levels }) => levels.reduce((s, v, i) => s + v * heard[bins[i]!]!, 0));
  const model = new Float64Array(BINS);
  for (let round = 0; round < 40; round++) {
    model.fill(1e-9);
    for (let n = 0; n < NOTES; n++) {
      const { bins, levels } = t[n]!;
      if (mix[n]! > 1e-6) for (let i = 0; i < bins.length; i++) model[bins[i]!]! += mix[n]! * levels[i]!;
    }
    for (let n = 0; n < NOTES; n++) {
      const { bins, levels } = t[n]!;
      let has = 1e-9;
      for (let i = 0; i < bins.length; i++) has += levels[i]! * model[bins[i]!]!;
      mix[n]! *= want[n]! / (has + SPARSE * want[n]!);
    }
  }
  const colours = new Array<number>(12).fill(0);
  for (let n = 0; n < NOTES; n++) colours[(LOW + n) % 12]! += mix[n]! * (LOW + n > 71 ? 0.7 : 1);
  const top = Math.max(1e-9, ...colours);
  return colours.map((c) => c / top);
}
/** Prefer explaining the sound with few notes. */
const SPARSE = 0.02;

const QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  sus4: [0, 5, 7],
  sus2: [0, 2, 7],
  add9: [0, 2, 4, 7],
  dim: [0, 3, 6],
  '5': [0, 7],
};
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Note names (0 = C) of a chord such as "F#m7" or "Bb". A slash bass is ignored. */
export function chordTones(name: string): number[] {
  const m = /^([A-G])([#b♯♭]?)([^/]*)/.exec(name);
  const tones = m && QUALITIES[m[3]!];
  if (!tones) throw new Error(`Unknown chord ${name}`);
  const root = LETTERS[m![1]!]! + (/[#♯]/.test(m![2]!) ? 1 : m![2] ? 11 : 0);
  return tones.map((t) => (t + root) % 12);
}

const BASIC = Array.from({ length: 12 }, (_, r) => [[0, 4, 7], [0, 3, 7]].map((q) => q.map((t) => (t + r) % 12))).flat();

/** How well the sound fits a set of note names: about 1 for a clean match, below 0.5 for another chord. */
export function chordFit(colours: number[], tones: number[]): number {
  const inside = tones.map((t) => colours[t]!).sort((a, b) => a - b);
  let outside = 0;
  for (let i = 0; i < 12; i++) if (!tones.includes(i)) outside += colours[i]! ** 2;
  const own = inside.reduce((s, v) => s + v * v, 0);
  // Every note has to be there: C and Am differ by a single one.
  const weakest = Math.min(1, inside[0]! / 0.4);
  return (own / (own + outside + 1e-9)) * (0.45 + 0.55 * weakest);
}

export function chordMatches(colours: number[], tones: number[]): boolean {
  // A seventh is one quiet string among six: the plain chord underneath is good enough.
  const fit = Math.max(chordFit(colours, tones), tones.length > 3 ? chordFit(colours, tones.slice(0, 3)) : 0);
  if (fit < ACCEPT) return false;
  const rival = Math.max(...BASIC.filter((b) => !b.every((t) => tones.includes(t)) && !tones.every((t) => b.includes(t))).map((b) => chordFit(colours, b)));
  return fit > rival - 0.02;
}
const ACCEPT = 0.62;

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** The plain major or minor chord this sounds most like, or null when it is none of them. */
export function chordHeard(colours: number[]): string | null {
  let best = 0.7;
  let name: string | null = null;
  BASIC.forEach((tones, i) => {
    const fit = chordFit(colours, tones);
    if (fit > best) {
      best = fit;
      name = NAMES[i >> 1]! + (i % 2 ? 'm' : '');
    }
  });
  return name;
}

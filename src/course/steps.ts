import type { GuitarView, Step } from './module1';
import { chordShape } from './shapes';

/** Short ways to write lessons down. */

type PlayStep = Extract<Step, { kind: 'play' }>;
type Extra = Partial<Pick<PlayStep, 'chords' | 'speeds' | 'meter' | 'position' | 'capo' | 'boxes'>>;
const lines = (text: string | string[]) => (typeof text === 'string' ? [text] : text);

/** Something to read, next to the guitar. */
export const tell = (title: string, text: string | string[], guitar: GuitarView, boxes?: string[]): Step => ({ kind: 'info', title, text: lines(text), guitar, ...(boxes ? { boxes } : {}) });

/** Note by note: everything waits until the right note is played. */
export const learn = (title: string, text: string | string[], chart: string, extra: Extra & { bpm?: number } = {}): Step => ({ kind: 'play', mode: 'wait', title, text: lines(text), chart, bpm: 76, ...extra });

/** In time with the click. */
export const time = (title: string, text: string | string[], chart: string, bpm: number, extra: Extra = {}): Step => ({ kind: 'play', mode: 'beat', title, text: lines(text), chart, bpm, speeds: [0.6, 0.8, 1], ...extra });

/** For a song well above everything before it. The second speed is the one to begin with. */
export const GENTLE = [0.55, 0.7, 0.85, 1];

/** The hand on a chord, on the 3D guitar. */
export const hand = (chord: string): GuitarView => ({ focus: 'frets', fingers: chordShape(chord).filter((p) => p.fret > 0) });

/** The same bars several times. */
export const times = (n: number, bars: string) => Array<string>(n).fill(bars).join(' | ');

/** One strumming pattern over a row of chords, one chord per bar. `x` stands for the chord. */
export const strum = (pattern: string, chords: string) =>
  chords
    .split(/\s+/)
    .map((c) => pattern.replaceAll('x', `[${c}]`))
    .join(' | ');

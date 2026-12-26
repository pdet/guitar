import { FPS } from './rates';
import type { Rhythm } from './rhythm';

/**
 * A strumming pattern is one bar, written as one character per slot: `d` down, `u` up, `.` nothing.
 * The hand swings evenly all the time, down on even slots and up on odd ones, and touches the
 * strings only where the pattern says so. Slots are half beats, or quarter beats where a slow song needs them.
 */
export type Strumming = string;

/** Slots per beat: above this tempo nobody swings the arm twice per beat. */
const FAST = 100;
export const slotsPerBeat = (bpm: number) => (bpm > FAST ? 2 : 4);

export const PRESETS: Record<3 | 4, { name: string; bar: Strumming }[]> = {
  4: [
    { name: 'Campfire pattern', bar: 'd.du.udu' },
    { name: 'Down on every beat', bar: 'd.d.d.d.' },
    { name: 'Down, down-up', bar: 'd.dud.du' },
    { name: 'Steady eighths', bar: 'dudududu' },
    { name: 'Push', bar: 'd..u..d.' },
    { name: 'Push and answer', bar: 'd..u.udu' },
    { name: 'Long, then up', bar: 'd..ud..u' },
    { name: 'Half bars', bar: 'd...d...' },
    { name: 'Half bars with a lift', bar: 'd...d.du' },
    { name: 'Late answer', bar: 'd.d..ud.' },
    { name: 'Down beats with a lift', bar: 'd.d.d.du' },
    { name: 'Two slow, four quick', bar: 'd.d.dudu' },
    { name: 'One slow, six quick', bar: 'd.dududu' },
  ],
  3: [
    { name: 'Waltz', bar: 'd.d.d.' },
    { name: 'Folk waltz', bar: 'd.dudu' },
    { name: 'One long, one lift', bar: 'd..ud.' },
    { name: 'One per bar', bar: 'd.....' },
    { name: 'Waltz with a lift', bar: 'd.d.du' },
    { name: 'All six', bar: 'dududu' },
  ],
};

/** The strokes of a song in slow quarter-beat slots: two short bars side by side, or one of its own. */
const SLOW: Record<3 | 4, Strumming[]> = {
  4: ['d.dud.dud.dud.du', 'd...d.d...d.d.d.', 'd..ud.dud..ud.du', 'd...d...d...d...', 'd.d.d.d.d.d.d.d.', 'd..u..d.d.dud.du', 'd...d.du.ud.d.du', 'd.......d.......'],
  3: ['d...d...d...', 'd.d.d.d.d.d.', 'd...d.dud.du', 'd...........', 'd...d.d.d...'],
};

export const patternsFor = (meter: 3 | 4, slots: number): Strumming[] => (slots === 4 ? SLOW[meter] : PRESETS[meter].map((p) => p.bar));

/** How strongly every slot of the bar is played, on average over the song. The strongest is 1. */
export function strumProfile(curve: Float32Array, { beats, meter, downbeat }: Rhythm, slots: number): number[] {
  const bars: number[][] = [];
  for (let b = downbeat; b + meter < beats.length; b += meter) {
    const bar: number[] = [];
    for (let k = 0; k < meter * slots; k++) {
      const i = b + Math.floor(k / slots);
      const at = Math.round((beats[i]! + ((beats[i + 1]! - beats[i]!) * (k % slots)) / slots) * FPS);
      let most = 0;
      for (let d = -2; d <= 2; d++) most = Math.max(most, curve[at + d] ?? 0);
      bar.push(Math.min(4, most));
    }
    bars.push(bar);
  }
  const mean = Array.from({ length: meter * slots }, (_, k) => bars.reduce((s, bar) => s + bar[k]!, 0) / Math.max(1, bars.length));
  const top = Math.max(1e-6, ...mean);
  return mean.map((v) => v / top);
}

/** Slots above `SURE` are certainly played, below `REST` certainly not. */
const SURE = 0.5;
const REST = 0.2;

/** The pattern of the song: every clear stroke as it was heard, and the doubtful ones as guitarists usually play them. */
export function findStrumming(curve: Float32Array, rhythm: Rhythm): Strumming {
  const slots = slotsPerBeat(rhythm.bpm);
  const profile = strumProfile(curve, rhythm, slots);
  // On the beat the hand strikes firmly. What is weak there is a drum, or a chord that rings on.
  const usual = patternsFor(rhythm.meter, slots).filter((bar) => profile.every((v, k) => (bar[k] === '.' ? v <= SURE : v >= (k % slots ? REST : SURE) || k === 0)));
  const gap = (bar: Strumming) => profile.reduce((sum, v, k) => sum + Math.abs((bar[k] === '.' ? 0 : 1) - Math.min(1, Math.max(0, (v - REST) / (SURE - REST)))), 0);
  const found = usual.length ? usual.reduce((a, b) => (gap(b) < gap(a) - 1e-9 ? b : a)) : profile.map((v, k) => (k === 0 || v >= 0.3 ? stroke(k) : '.')).join('');
  return slots === 4 ? unhurried(found) : found;
}

/** With nothing played between the half beats, the hand swings once per beat: down on it, up in between. */
export const unhurried = (bar: Strumming): Strumming =>
  [...bar].some((c, k) => k % 2 && c !== '.') ? bar : [...bar].filter((_, k) => k % 2 === 0).map((c, k) => (c === '.' ? c : stroke(k))).join('');

/** The hand is always on its way down on even slots and up on odd ones. */
export const stroke = (slot: number): 'd' | 'u' => (slot % 2 ? 'u' : 'd');

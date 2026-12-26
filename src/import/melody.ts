import type { Harmony } from './chords';
import { FPS, KEYS, LOWEST_KEY, type Roll } from './model';

export interface TuneNote {
  midi: number;
  /** Seconds from the start of the recording. */
  at: number;
  length: number;
  /** 0 to 1: how clearly it was heard. */
  strength: number;
}

const LOW = 48;
const HIGH = 86;
const RANGE = HIGH - LOW + 1;

/** Found by trying many settings against songs with known melodies. */
export const TUNING = {
  /** Costs of starting to sing, of any change of note, and of every semitone in it. */
  enter: 0.4,
  change: 0.02,
  leap: 0.034,
  /** How attractive silence is. */
  rest: 0.02,
  /** How much a note is held back by a stronger one above it: tunes sit on top of the strumming. */
  under: 1.05,
  /** What a note outside the song's key loses. */
  foreign: 0.22,
  /** How much a fresh attack speaks for a new note. */
  attack: 0.26,
  /** The attack that makes a held note count as played again. */
  again: 0.8,
};

/** The major scale that holds most of the chords, as twelve yes/no answers. */
export function findKey(harmony: Harmony): { tonic: number; inside: boolean[] } {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  // Chords of a major key, by distance from its tonic.
  const home: Record<string, number> = { '0': 1.2, '5': 1, '7': 1, '9m': 1, '2m': 0.7, '4m': 0.7 };
  let best = -1;
  let tonic = 0;
  for (let t = 0; t < 12; t++) {
    let sum = 0;
    for (const c of harmony.chords) {
      if (!c.name) continue;
      const minor = c.name.endsWith('m');
      const root = names.indexOf(c.name.replace('m', ''));
      sum += (home[`${(root - t + 12) % 12}${minor ? 'm' : ''}`] ?? 0) * c.beats;
    }
    if (sum > best) {
      best = sum;
      tonic = t;
    }
  }
  const scale = [0, 2, 4, 5, 7, 9, 11].map((s) => (s + tonic) % 12);
  return { tonic, inside: names.map((_, i) => scale.includes(i)) };
}

/**
 * The line you would hum along to: the strongest voice on top of everything else, moving in
 * sensible steps, with notes that start on the beat or on an even fraction of it.
 */
export function findMelody(roll: Roll, beats: number[], harmony: Harmony, tuning = TUNING): TuneNote[] {
  const { inside } = findKey(harmony);
  const gap = beats.length > 1 ? (beats.at(-1)! - beats[0]!) / (beats.length - 1) : 0.5;
  const parts = gap > 0.72 ? 4 : 2;
  const slots: number[] = [];
  for (let b = 0; b + 1 < beats.length; b++) for (let p = 0; p < parts; p++) slots.push(beats[b]! + ((beats[b + 1]! - beats[b]!) * p) / parts);
  const n = slots.length;
  if (!n) return [];
  const slot = gap / parts;
  const cell = (f: number, m: number) => f * KEYS + m - LOWEST_KEY;
  const frame = (t: number) => Math.max(0, Math.min(roll.frames - 1, Math.round(t * FPS)));

  // For every slot and note: how much it sounds, and how clearly it is struck at the start.
  const gain = new Float64Array(n * RANGE);
  const level = new Float64Array(n * RANGE);
  const attack = new Float64Array(n * RANGE);
  const when = new Float32Array(n * RANGE);
  for (let i = 0; i < n; i++) {
    const a = frame(slots[i]! + slot * 0.2);
    const b = Math.max(a + 1, frame(slots[i]! + slot * 0.95));
    const s0 = frame(slots[i]! - Math.min(0.09, slot * 0.4));
    const s1 = frame(slots[i]! + Math.min(0.12, slot * 0.5));
    let above = 0;
    for (let k = RANGE - 1; k >= 0; k--) {
      const m = LOW + k;
      let sum = 0;
      for (let f = a; f < b; f++) sum += roll.sounding[cell(f, m)]!;
      const v = sum / (b - a);
      const at = i * RANGE + k;
      level[at] = v;
      let hit = 0;
      let hitAt = slots[i]!;
      for (let f = s0; f <= s1; f++) {
        const x = roll.struck[cell(f, m)]!;
        if (x > hit) {
          hit = x;
          hitAt = f / FPS;
        }
      }
      attack[at] = hit;
      when[at] = hit > 0.3 ? hitAt : slots[i]!;
      const comfortable = m < 55 ? 0.6 : m > 79 ? 0.75 : 1;
      gain[at] = v * comfortable - tuning.under * above - (inside[m % 12] ? 0 : tuning.foreign);
      // A note's own overtones must not hide it, so only what is clearly there counts.
      above = Math.max(above, v - 0.12);
    }
  }

  const rest = RANGE;
  let score = new Float64Array(RANGE + 1);
  const from = new Uint8Array(n * (RANGE + 1));
  for (let i = 0; i < n; i++) {
    const next = new Float64Array(RANGE + 1);
    for (let k = 0; k <= RANGE; k++) {
      let best = -Infinity;
      let source = k;
      const struck = k === rest ? 0 : tuning.attack * (attack[i * RANGE + k]! - 0.4);
      for (let j = 0; j <= RANGE; j++) {
        const step = Math.abs(k - j);
        const price = j === k ? 0 : k === rest ? 0 : j === rest ? tuning.enter - struck : tuning.change + tuning.leap * step + (step > 12 ? 0.4 : 0) - struck;
        const v = score[j]! - price;
        if (v > best) {
          best = v;
          source = j;
        }
      }
      next[k] = best + (k === rest ? tuning.rest : gain[i * RANGE + k]!);
      from[i * (RANGE + 1) + k] = source;
    }
    score = next;
  }
  const path = new Uint8Array(n);
  let state = score.indexOf(Math.max(...score));
  for (let i = n - 1; i >= 0; i--) {
    path[i] = state;
    state = from[i * (RANGE + 1) + state]!;
  }

  const notes: TuneNote[] = [];
  let sum = 0;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const k = path[i]!;
    if (k === rest) continue;
    const at = i * RANGE + k;
    const held = i > 0 && path[i - 1] === k && attack[at]! < tuning.again;
    const end = slots[i + 1] ?? slots[i]! + slot;
    if (held) {
      const note = notes.at(-1)!;
      note.length = end - note.at;
      note.strength = (sum += level[at]!) / ++count;
    } else {
      const last = notes.at(-1);
      if (last && last.at + last.length > when[at]!) last.length = Math.max(0.05, when[at]! - last.at);
      sum = level[at]!;
      count = 1;
      notes.push({ midi: LOW + k, at: when[at]!, length: end - when[at]!, strength: sum });
    }
  }
  return notes;
}

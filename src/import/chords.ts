import { FPS, KEYS, LOWEST_KEY, type Roll } from './model';
import type { Rhythm } from './rhythm';

export interface ChordAt {
  /** For example "G", "Am" or "D7". Empty when nothing clear is playing. */
  name: string;
  /** Beat index where it starts, and how many beats it lasts. */
  beat: number;
  beats: number;
}

export interface Harmony {
  chords: ChordAt[];
}

const ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const KINDS = [
  { suffix: '', tones: [0, 4, 7] },
  { suffix: 'm', tones: [0, 3, 7] },
];
export const CHORDS = KINDS.flatMap((kind) => ROOTS.map((root, r) => ({ name: root + kind.suffix, root: r, tones: kind.tones.map((t) => (t + r) % 12) })));

/** Running totals of the twelve note names, for the whole range and for the bass alone: subtract two rows to get a stretch. */
function tally(roll: Roll) {
  const whole = [new Float64Array(12)];
  const bass = [new Float64Array(12)];
  for (let f = 0; f < roll.frames; f++) {
    const all = whole[f]!.slice();
    const low = bass[f]!.slice();
    for (let midi = LOWEST_KEY; midi <= 84; midi++) {
      const v = roll.sounding[f * KEYS + midi - LOWEST_KEY]!;
      if (v < 0.12) continue;
      if (midi >= 40) all[midi % 12]! += v * (midi > 72 ? 0.5 : 1);
      if (midi < 55) low[midi % 12]! += v * (midi < 48 ? 1 : 0.4);
    }
    whole.push(all);
    bass.push(low);
  }
  const part = (rows: Float64Array[], from: number, to: number) => rows[to]!.map((v, i) => Math.max(0, v - rows[from]![i]!));
  return { whole: (from: number, to: number) => part(whole, from, to), bass: (from: number, to: number) => part(bass, from, to) };
}

const unit = (v: Float64Array) => {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return n > 1e-6 ? v.map((x) => x / n) : v;
};

/** How well every chord explains a stretch of sound. */
function explain(whole: Float64Array, bass: Float64Array): number[] {
  const c = unit(whole.map((x) => Math.sqrt(x)));
  const l = unit(bass);
  const all = c.reduce((s, x) => s + x, 0);
  return CHORDS.map((chord) => {
    const inside = chord.tones.reduce((s, t) => s + c[t]!, 0);
    return inside / Math.sqrt(3) - 0.22 * (all - inside) + 0.32 * l[chord.root]! + 0.1 * l[chord.tones[2]!]!;
  });
}

/**
 * How clearly one chord gives way to another at every moment: how much worse the chord before explains
 * what follows, and the other way round. Mean 0, spread 1.
 */
export function chordChanges(roll: Roll): Float64Array {
  const reach = Math.round(0.55 * FPS);
  const heard = tally(roll);
  const fits = Array.from({ length: Math.max(0, roll.frames - reach + 1) }, (_, f) => {
    const fit = explain(heard.whole(f, f + reach), heard.bass(f, f + reach));
    return { fit, best: fit.indexOf(Math.max(...fit)) };
  });
  const out = new Float64Array(roll.frames);
  for (let f = reach; f + reach <= roll.frames && f < roll.frames; f++) {
    const a = fits[f - reach]!;
    const b = fits[f]!;
    out[f] = a.fit[a.best]! - a.fit[b.best]! + b.fit[b.best]! - b.fit[a.best]!;
  }
  const mean = out.reduce((s, v) => s + v, 0) / Math.max(1, out.length);
  const spread = Math.sqrt(out.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, out.length)) || 1;
  return out.map((v) => (v - mean) / spread);
}

export function findChords(roll: Roll, { beats, meter, downbeat }: Rhythm): Harmony {
  const heard = tally(roll);
  const frame = (seconds: number) => Math.max(0, Math.min(roll.frames, Math.round(seconds * FPS)));
  const loud: number[] = [];
  const fit = beats.map((beat, b) => {
    const from = frame(beat);
    const to = Math.max(from, frame(beats[b + 1] ?? beat + 0.5));
    const whole = heard.whole(from, to);
    loud.push(whole.reduce((s, x) => s + x, 0));
    return explain(whole, heard.bass(from, to));
  });
  const typical = [...loud].sort((a, b) => a - b)[loud.length >> 1] ?? 0;

  // Chords mostly change where a bar starts, sometimes in the middle, rarely elsewhere.
  const path = follow(fit, (b) => {
    const place = (((b - downbeat) % meter) + meter) % meter;
    return place === 0 ? 0.35 : meter === 4 && place === 2 ? 0.75 : 1.3;
  });

  const chords: ChordAt[] = [];
  path.forEach((c, b) => {
    const name = loud[b]! < typical * 0.08 ? '' : CHORDS[c]!.name;
    const last = chords.at(-1);
    if (last && last.name === name) last.beats++;
    else chords.push({ name, beat: b, beats: 1 });
  });
  return { chords };
}

/** The most likely chord at every beat when changing chord on beat `b` costs `price(b)`. */
function follow(fit: number[][], price: (b: number) => number): number[] {
  let score = fit[0]?.slice() ?? [];
  const from: Int32Array[] = [];
  for (let b = 1; b < fit.length; b++) {
    const top = score.indexOf(Math.max(...score));
    const back = new Int32Array(CHORDS.length);
    score = fit[b]!.map((v, c) => {
      const moved = score[top]! - price(b);
      back[c] = moved > score[c]! ? top : c;
      return v + Math.max(score[c]!, moved);
    });
    from.push(back);
  }
  const path: number[] = [];
  let c = score.indexOf(Math.max(...score));
  for (let b = fit.length - 1; b >= 0; b--) {
    path[b] = c;
    if (b > 0) c = from[b - 1]![c]!;
  }
  return path;
}

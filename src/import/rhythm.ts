import { FFT } from '../audio/dsp';
import { FPS, HOP } from './rates';

export interface Rhythm {
  /** Average tempo in beats per minute. */
  bpm: number;
  /** Time of every beat in seconds. Real recordings speed up and slow down, so these are not evenly spaced. */
  beats: number[];
  /** Beats in a bar: 3 or 4. */
  meter: 3 | 4;
  /** Index of the first beat that opens a bar. */
  downbeat: number;
}

/** How much new sound appears in every frame: high at drum hits, strums and sung syllables. */
export function attackCurve(audio: Float32Array): Float32Array {
  const size = 1024;
  const fft = new FFT(size);
  const frames = Math.ceil(audio.length / HOP);
  const bands = 40;
  const edges = Array.from({ length: bands + 1 }, (_, i) => Math.round(2 * (size / 2 / 2) ** (i / bands)));
  const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let before = new Float64Array(bands);
  let earlier = new Float64Array(bands);
  const out = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const start = f * HOP - size / 2;
    for (let i = 0; i < size; i++) re[i] = (audio[start + i] ?? 0) * window[i]!;
    im.fill(0);
    fft.forward(re, im);
    const now = new Float64Array(bands);
    let sum = 0;
    for (let b = 0; b < bands; b++) {
      let e = 0;
      for (let k = edges[b]!; k < Math.max(edges[b]! + 1, edges[b + 1]!); k++) e += re[k]! ** 2 + im[k]! ** 2;
      now[b] = Math.log(1 + 30 * Math.sqrt(e));
      sum += Math.max(0, now[b]! - Math.max(before[b]!, earlier[b]!));
    }
    out[f] = f > 1 ? sum : 0;
    earlier = before;
    before = now;
  }
  return level(out);
}

/** Remove slow changes in loudness and scale to a standard deviation of one. */
function level(x: Float32Array): Float32Array {
  const half = Math.round(FPS * 0.8);
  const total = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) total[i + 1] = total[i]! + x[i]!;
  const out = x.map((v, i) => {
    const a = Math.max(0, i - half);
    const b = Math.min(x.length, i + half);
    return Math.max(0, v - (total[b]! - total[a]!) / (b - a));
  });
  const spread = Math.sqrt(out.reduce((sum, v) => sum + v * v, 0) / Math.max(1, out.length)) || 1;
  return out.map((v) => v / spread);
}

/** Tempos that fit the attacks, as frames per beat. `match` is relative to the best one. */
function likelyPeriods(curve: Float32Array): { period: number; match: number }[] {
  const longest = Math.ceil((60 / 50) * FPS) * 4;
  const repeat = new Float64Array(longest + 2);
  for (let lag = 1; lag <= longest; lag++) {
    let sum = 0;
    for (let i = lag; i < curve.length; i++) sum += curve[i]! * curve[i - lag]!;
    repeat[lag] = sum / Math.max(1, curve.length - lag);
  }
  const at = (lag: number) => {
    const i = Math.floor(lag);
    return i + 1 > longest ? 0 : repeat[i]! + (repeat[i + 1]! - repeat[i]!) * (lag - i);
  };
  const tried: { period: number; match: number }[] = [];
  for (let bpm = 50; bpm <= 200; bpm += 0.25) {
    const lag = (60 / bpm) * FPS;
    tried.push({ period: lag, match: at(lag) + 0.6 * at(2 * lag) + 0.3 * at(3 * lag) + 0.4 * at(4 * lag) });
  }
  const peaks = tried.filter((t, i) => t.match > 0 && t.match >= (tried[i - 1]?.match ?? 0) && t.match > (tried[i + 1]?.match ?? 0));
  peaks.sort((a, b) => b.match - a.match);
  return peaks.slice(0, 8).map((p) => ({ period: p.period, match: p.match / peaks[0]!.match }));
}

/** How welcome a chord change is on each beat of the bar. */
const PLACES: Record<3 | 4, number[]> = { 4: [1, -0.45, -0.1, -0.45], 3: [1, -0.5, -0.5] };

/**
 * Walks through the song in steps close to one beat (dynamic programming, after Ellis 2007), counting
 * the beats of the bar on the way. Beats want attacks, and the first beat of a bar wants a new chord.
 * `changes` comes from `chordChanges`.
 */
function walk(curve: Float32Array, changes: Float64Array, period: number, meter: 3 | 4) {
  const n = curve.length;
  // Attacks a frame or two off still count, and one loud crash must not outweigh the rest.
  const soft = Float64Array.from(curve, (v, i) => Math.min(3, Math.max(v, 0.8 * (curve[i - 1] ?? 0), 0.8 * (curve[i + 1] ?? 0))));
  const near = Math.floor(period * 0.8);
  const far = Math.ceil(period * 1.25);
  const cost = Float64Array.from({ length: far - near + 1 }, (_, k) => 200 * Math.log((k + near) / period) ** 2);
  const score = PLACES[meter].map(() => new Float64Array(n));
  const from = PLACES[meter].map(() => new Int32Array(n).fill(-1));
  for (let i = 0; i < n; i++) {
    for (let p = 0; p < meter; p++) {
      const before = score[(p + meter - 1) % meter]!;
      // A song can start on any beat of the bar.
      let best = i < far ? 0 : -Infinity;
      for (let d = near; d <= far && d <= i; d++) {
        const v = before[i - d]! - cost[d - near]!;
        if (v > best) {
          best = v;
          from[p]![i] = i - d;
        }
      }
      score[p]![i] = soft[i]! + PLACES[meter][p]! * (changes[i] ?? 0) + best;
    }
  }
  let place = 0;
  let last = n - 1;
  for (let p = 0; p < meter; p++) {
    for (let i = Math.max(0, n - far); i < n; i++) {
      if (score[p]![i]! > score[place]![last]!) {
        place = p;
        last = i;
      }
    }
  }
  const beats: number[] = [];
  let first = place;
  for (let i = last, p = place; i >= 0; i = from[p]![i]!, p = (p + meter - 1) % meter) {
    beats.unshift(i);
    first = p;
    if (from[p]![i]! < 0) break;
  }
  const downbeat = (meter - first) % meter;
  // Do the chords really change where the bars start, more than on the other beats?
  const sums = [0, 0];
  const counts = [1e-9, 1e-9];
  beats.forEach((b, i) => {
    const k = (i - downbeat + meter) % meter === 0 ? 0 : 1;
    sums[k]! += changes[b] ?? 0;
    counts[k]! += 1;
  });
  // How much of all that is played falls on beats and half beats?
  let on = 0;
  let all = 1e-9;
  for (let k = 0; k + 1 < beats.length; k++) {
    const length = beats[k + 1]! - beats[k]!;
    for (let i = beats[k]!; i < beats[k + 1]!; i++) {
      const halves = ((i - beats[k]!) / length) * 2;
      all += curve[i]!;
      if ((Math.abs(halves - Math.round(halves)) * length) / 2 <= 2.5) on += curve[i]!;
    }
  }
  return { beats, downbeat, fit: sums[0]! / counts[0]! - sums[1]! / counts[1]!, bars: counts[0]!, cover: on / all };
}

/**
 * Tempo, beats and bars. Attacks alone cannot settle the tempo: strumming off the beat repeats
 * just as well at two thirds of it. So the likely tempos are all tried, and the one wins where
 * the chords change with the bars and little is played between beats and half beats.
 * The weights were tuned on songs of known tempo and checked on others.
 */
export function findRhythm(curve: Float32Array, changes: Float64Array): Rhythm {
  const tries = likelyPeriods(curve).flatMap(({ period, match }) => ([4, 3] as const).map((meter) => ({ period, match, meter, ...walk(curve, changes, period, meter) })));
  if (!tries.length) return { bpm: 100, beats: [], meter: 4, downbeat: 0 };
  const most = Math.max(...tries.map((t) => t.bars));
  const worth = (t: (typeof tries)[number]) => {
    const usual = Math.log2((60 * FPS) / t.period / 115) / 0.7;
    return 2.2 * Math.log(t.match) + 1.8 * t.fit * (t.bars / most) ** 0.25 + 7.2 * t.cover - 0.5 * usual ** 2 - (t.meter === 3 ? 0.2 : 0);
  };
  const best = tries.reduce((a, t) => (worth(t) > worth(a) ? t : a));
  const beats = best.beats.map((b) => b / FPS);
  const step = best.period / FPS;
  // Carry on evenly to both ends of the song.
  let { downbeat } = best;
  while (beats.length && beats[0]! > step * 0.7) {
    beats.unshift(beats[0]! - step);
    downbeat = (downbeat + 1) % best.meter;
  }
  while (beats.length && beats.at(-1)! < curve.length / FPS - step * 0.7) beats.push(beats.at(-1)! + step);
  return { bpm: (60 * (beats.length - 1)) / Math.max(1e-6, beats.at(-1)! - beats[0]!), beats: smooth(beats), meter: best.meter, downbeat };
}

/** Single beats wobble by a few hundredths of a second; music does not. */
function smooth(beats: number[]): number[] {
  return beats.map((b, i) => {
    const reach = Math.min(4, i, beats.length - 1 - i);
    if (!reach) return b;
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += beats[i + k]!;
    return sum / (2 * reach + 1);
  });
}

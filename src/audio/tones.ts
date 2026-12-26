/** A sound faded in and out, so that a tone does not smear over its neighbours. */
export function hann(x: Float32Array, out = new Float32Array(x.length)) {
  const fade = fadeFor(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i]! * fade[i]!;
  return out;
}

const fades = new Map<number, Float64Array>();
function fadeFor(size: number) {
  let fade = fades.get(size);
  if (!fade) {
    const k = (2 * Math.PI) / (size - 1);
    fade = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(k * i));
    fades.set(size, fade);
  }
  return fade;
}

/** Tones measured in one pass. Six take little longer than one, which would mostly wait for its own last step. */
const LANES = 6;

/** Measures how strong certain tones are in a sound (Goertzel's method). One that is listed twice is measured once. */
export class Tones {
  private readonly at = new Map<number, number>();
  private readonly turns: Float64Array;
  private faded = new Float32Array(0);

  constructor(freqs: number[], rate: number) {
    for (const f of freqs) if (!this.at.has(f)) this.at.set(f, this.at.size);
    this.turns = new Float64Array(Math.ceil(this.at.size / LANES) * LANES);
    for (const [f, i] of this.at) this.turns[i] = 2 * Math.cos((2 * Math.PI * f) / rate);
  }

  /** The strength in `x` of each of these tones, by frequency. Others cannot be asked for. */
  in(x: Float32Array): (freq: number) => number {
    if (this.faded.length < x.length) this.faded = new Float32Array(x.length);
    const strengths = goertzel(hann(x, this.faded), x.length, this.turns);
    return (freq) => strengths[this.at.get(freq)!]!;
  }
}

/** For the first `n` samples of `x`. `turns` are the tones, each as twice the cosine of its step per sample. */
function goertzel(x: Float32Array, n: number, turns: Float64Array) {
  const odd = n % 2;
  const first = odd ? x[0]! : 0;
  const out = new Float64Array(turns.length);
  const size = (c: number, s: number, t: number) => Math.sqrt(Math.max(0, s * s + t * t - c * s * t)) / n;
  for (let k = 0; k < turns.length; k += LANES) {
    const c0 = turns[k]!;
    const c1 = turns[k + 1]!;
    const c2 = turns[k + 2]!;
    const c3 = turns[k + 3]!;
    const c4 = turns[k + 4]!;
    const c5 = turns[k + 5]!;
    let [s0, s1, s2, s3, s4, s5] = [first, first, first, first, first, first];
    let [t0, t1, t2, t3, t4, t5] = [0, 0, 0, 0, 0, 0];
    for (let i = odd; i < n; i += 2) {
      const v = x[i]!;
      const w = x[i + 1]!;
      t0 = v + c0 * s0 - t0;
      t1 = v + c1 * s1 - t1;
      t2 = v + c2 * s2 - t2;
      t3 = v + c3 * s3 - t3;
      t4 = v + c4 * s4 - t4;
      t5 = v + c5 * s5 - t5;
      s0 = w + c0 * t0 - s0;
      s1 = w + c1 * t1 - s1;
      s2 = w + c2 * t2 - s2;
      s3 = w + c3 * t3 - s3;
      s4 = w + c4 * t4 - s4;
      s5 = w + c5 * t5 - s5;
    }
    out[k] = size(c0, s0, t0);
    out[k + 1] = size(c1, s1, t1);
    out[k + 2] = size(c2, s2, t2);
    out[k + 3] = size(c3, s3, t3);
    out[k + 4] = size(c4, s4, t4);
    out[k + 5] = size(c5, s5, t5);
  }
  return out;
}

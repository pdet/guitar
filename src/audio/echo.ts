import { FFT } from './dsp';

/** Less than this removed means the microphone does not hear the app at all. */
export const LEAK_DB = 3;

/** Loudness is averaged over roughly this many blocks: about 2.5 seconds. */
const VOLUME_MEMORY = 1 - 1 / 235;

/** How far the arrival of the brush sound has to stand out of what was learned. Noise alone reaches 14, speakers at least 19. */
const CLEAR = 16;

/**
 * Checking whether the sound check still fits: blocks per look, and how many more bad looks than good ones
 * prove that it does not. One long note of the guitar can spoil a few.
 */
const LOOK = 16;
const PROOF = 9;
/** The microphone hears at most this much more than the app alone would sound: nobody plays. */
const ALONE = 1.5;
/** Share of the app's sound that has to be found where it was predicted. */
const FITS = 0.6;

/** A set of spectra, one per slice of time. */
class Slices {
  readonly re: Float64Array[];
  readonly im: Float64Array[];

  constructor(partitions: number, bins: number) {
    const make = () => Array.from({ length: partitions }, () => new Float64Array(bins));
    this.re = make();
    this.im = make();
  }

  clear() {
    for (const r of [...this.re, ...this.im]) r.fill(0);
  }
}

/**
 * Removes the app's own sound from the microphone signal.
 *
 * The app knows exactly what it is playing. From the recording of a short sound check,
 * `train` works out how that sound reaches the microphone (speaker, room, delay). From
 * then on `process` subtracts it, leaving the guitar.
 *
 * It deliberately does not keep learning while the player plays: long band notes and the
 * guitar itself would pull it off course. Only the loudness is followed, because people do
 * reach for the volume keys.
 */
export class EchoCanceller {
  /** The part of the last block explained by the app's own sound. */
  readonly echo: Float32Array;
  /** The sound check no longer describes the room, so it is worth doing again. */
  outdated = false;

  private readonly fft: FFT;
  private readonly bins: number;
  private readonly refTail: Float64Array;
  /** Spectra of what the app played, newest first via `head`. */
  private readonly played: Slices;
  private head = 0;
  /** How a sound travels from the speaker to the microphone, as spectra of short filters. */
  private readonly path: Slices;
  private learned = false;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private readonly guess: Float64Array;
  private silentBlocks = Infinity;

  /** Loudness of the app's sound compared with the sound check. */
  private volume = 1;
  private match = 0;
  private expected = 0;
  /** The same over the last blocks only, and all that the microphone heard meanwhile. */
  private look = { match: 0, expected: 0, all: 0, blocks: 0 };
  private bad = 0;

  constructor(
    readonly block = 256,
    readonly partitions = 24,
  ) {
    const size = block * 2;
    this.fft = new FFT(size);
    this.bins = block + 1;
    this.refTail = new Float64Array(block);
    this.re = new Float64Array(size);
    this.im = new Float64Array(size);
    this.guess = new Float64Array(block);
    this.echo = new Float32Array(block);
    this.played = new Slices(partitions, this.bins);
    this.path = new Slices(partitions, this.bins);
  }

  /** Cleans one block of microphone samples in place, given what the app played. */
  process(mic: Float32Array, ref: Float32Array) {
    const { block, guess, echo } = this;
    if (!this.learned || !this.hearing(ref)) {
      echo.fill(0);
      return;
    }
    this.remember(ref);
    // Digital silence: muted or unplugged. It does not hear the app either, and subtracting would add its sound.
    if (mic.every((v) => v === 0)) {
      echo.fill(0);
      return;
    }
    this.predict();
    this.followVolume(mic);
    for (let i = 0; i < block; i++) {
      echo[i] = this.volume * guess[i]!;
      mic[i]! -= echo[i]!;
    }
  }

  /**
   * Learn from a recording of the app playing while nobody else does.
   * Returns how much of the app's sound can be removed (dB) and its delay in samples.
   */
  train(recording: { mic: Float32Array; ref: Float32Array }[]): { leaks: boolean; removed: number; delay: number } {
    const { block, partitions, bins, re, im } = this;
    const join = (key: 'mic' | 'ref') => {
      const all = new Float64Array(recording.length * block);
      recording.forEach((r, i) => all.set(r[key], i * block));
      return all;
    };
    const response = roomResponse(join('ref'), join('mic'), block * partitions);
    for (let p = 0; p < partitions; p++) {
      re.fill(0);
      im.fill(0);
      re.set(response.subarray(p * block, (p + 1) * block));
      this.fft.forward(re, im);
      this.path.re[p]!.set(re.subarray(0, bins));
      this.path.im[p]!.set(im.subarray(0, bins));
    }

    this.forgetSound();
    let heard = 1e-12;
    let remaining = 1e-12;
    for (const { mic, ref } of recording) {
      if (!this.hearing(ref)) continue;
      this.remember(ref);
      this.predict();
      for (let i = 0; i < block; i++) {
        heard += mic[i]! ** 2;
        remaining += (mic[i]! - this.guess[i]!) ** 2;
      }
    }
    this.forgetSound();
    const removed = 10 * Math.log10(heard / remaining);
    this.outdated = false;
    let delay = 0;
    for (let i = 0; i < response.length; i++) if (Math.abs(response[i]!) > Math.abs(response[delay]!)) delay = i;
    // Headphones: there is nothing to cancel, so make sure nothing is ever added.
    // Somebody talking can drown the brush sound, but the moment of its arrival still stands out.
    const usual = Math.sqrt(response.reduce((sum, v) => sum + v * v, 0) / response.length);
    this.learned = removed >= LEAK_DB || Math.abs(response[delay]!) > CLEAR * usual;
    return { leaks: this.learned, removed, delay };
  }

  /** Whether the app is playing, or its last sound may still be in the room. */
  private hearing(ref: Float32Array) {
    let loud = 0;
    for (let i = 0; i < ref.length; i++) loud += ref[i]! ** 2;
    this.silentBlocks = loud > 1e-9 * ref.length ? 0 : this.silentBlocks + 1;
    return this.silentBlocks <= this.partitions + 1;
  }

  /** The guitar has little in common with the prediction, so over a few seconds it averages out. */
  private followVolume(mic: Float32Array) {
    let match = 0;
    let expected = 0;
    let all = 0;
    for (let i = 0; i < this.block; i++) {
      match += mic[i]! * this.guess[i]!;
      expected += this.guess[i]! ** 2;
      all += mic[i]! ** 2;
    }
    if (expected < 1e-8 * this.block) return;
    this.checkFit(match, expected, all);
    this.match = VOLUME_MEMORY * this.match + match;
    this.expected = VOLUME_MEMORY * this.expected + expected;
    const now = Math.max(0, Math.min(6, this.match / this.expected));
    this.volume = Math.abs(now - 1) < 0.15 ? 1 : now;
  }

  /**
   * After the laptop was moved the app's sound is still there, but not as predicted. That can only be
   * told while nothing else is much louder, and then the guitar cannot be the reason.
   */
  private checkFit(match: number, expected: number, all: number) {
    const { look } = this;
    look.match += match;
    look.expected += expected;
    look.all += all;
    if (++look.blocks < LOOK) return;
    const found = Math.max(0, look.match) ** 2 / look.expected / Math.min(look.all, look.expected);
    const bad = look.all < ALONE * look.expected && found < FITS;
    this.bad = bad ? Math.min(PROOF, this.bad + 1) : Math.max(0, this.bad - 1);
    if (this.bad === PROOF) this.outdated = true;
    this.look = { match: 0, expected: 0, all: 0, blocks: 0 };
  }

  private remember(ref: Float32Array) {
    const { block, bins, re, im } = this;
    for (let i = 0; i < block; i++) {
      re[i] = this.refTail[i]!;
      re[i + block] = this.refTail[i] = ref[i]!;
    }
    im.fill(0);
    this.fft.forward(re, im);
    this.head = (this.head + this.partitions - 1) % this.partitions;
    this.played.re[this.head]!.set(re.subarray(0, bins));
    this.played.im[this.head]!.set(im.subarray(0, bins));
  }

  /** Fills `guess` with the app's sound as it should arrive at the microphone. */
  private predict() {
    const { block, bins, re, im, path, played } = this;
    re.fill(0);
    im.fill(0);
    for (let p = 0; p < this.partitions; p++) {
      const x = (this.head + p) % this.partitions;
      const [xr, xi, hr, hi] = [played.re[x]!, played.im[x]!, path.re[p]!, path.im[p]!];
      for (let k = 0; k < bins; k++) {
        re[k]! += xr[k]! * hr[k]! - xi[k]! * hi[k]!;
        im[k]! += xr[k]! * hi[k]! + xi[k]! * hr[k]!;
      }
    }
    this.mirror(re, im);
    this.fft.inverse(re, im);
    for (let i = 0; i < block; i++) this.guess[i] = re[i + block]!;
  }

  private mirror(re: Float64Array, im: Float64Array) {
    const size = this.block * 2;
    im[0] = 0;
    im[this.block] = 0;
    for (let k = 1; k < this.block; k++) {
      re[size - k] = re[k]!;
      im[size - k] = -im[k]!;
    }
  }

  private forgetSound() {
    this.refTail.fill(0);
    this.silentBlocks = Infinity;
    this.played.clear();
    // Start out trusting the sound check.
    this.volume = 1;
    this.match = this.expected = 1e-3 * this.block;
    this.look = { match: 0, expected: 0, all: 0, blocks: 0 };
    this.bad = 0;
  }
}

/**
 * The impulse response of `taps` samples that best explains `mic` as an echo of `ref`,
 * in the least-squares sense, found by conjugate gradients.
 */
function roomResponse(ref: Float64Array, mic: Float64Array, taps: number): Float64Array {
  const size = 2 ** Math.ceil(Math.log2(ref.length + taps));
  const fft = new FFT(size);
  const spectrum = (x: Float64Array, re = new Float64Array(size), im = new Float64Array(size)) => {
    re.fill(0).set(x);
    im.fill(0);
    fft.forward(re, im);
    return { re, im };
  };
  const x = spectrum(ref);
  const y = spectrum(mic);
  const power = x.re.map((v, k) => v * v + x.im[k]! ** 2);

  // Correlation of what was played with what arrived.
  const cr = x.re.map((v, k) => v * y.re[k]! + x.im[k]! * y.im[k]!);
  const ci = x.re.map((v, k) => v * y.im[k]! - x.im[k]! * y.re[k]!);
  fft.inverse(cr, ci);

  // Frequencies that were never played cannot be learned: keep those at zero.
  const caution = 2e-3 * ref.reduce((sum, v) => sum + v * v, 1e-9);
  const [re, im] = [new Float64Array(size), new Float64Array(size)];
  const apply = (h: Float64Array) => {
    spectrum(h, re, im);
    for (let k = 0; k < size; k++) {
      re[k]! *= power[k]!;
      im[k]! *= power[k]!;
    }
    fft.inverse(re, im);
    return h.map((v, i) => re[i]! + caution * v);
  };

  const dot = (a: Float64Array, b: Float64Array) => a.reduce((sum, v, i) => sum + v * b[i]!, 0);
  const h = new Float64Array(taps);
  const rest = cr.slice(0, taps);
  let step = rest.slice();
  let error = dot(rest, rest);
  const enough = error * 1e-8;
  for (let i = 0; i < 40 && error > enough; i++) {
    const image = apply(step);
    const size = error / dot(step, image);
    for (let k = 0; k < taps; k++) {
      h[k]! += size * step[k]!;
      rest[k]! -= size * image[k]!;
    }
    const next = dot(rest, rest);
    step = rest.map((v, k) => v + (next / error) * step[k]!);
    error = next;
  }
  return h;
}

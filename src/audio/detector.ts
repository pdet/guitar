import { freqToMidi, midiToFreq } from '../music';
import { FFT, lowPass } from './dsp';
import { EchoCanceller } from './echo';
import { LISTEN_CEILING } from './sounds';
import { CHORD_TONES, chordHeard, chordMatches, noteColours } from './strum';
import { hann, Tones } from './tones';

/**
 * Listens to a mono microphone stream and reports two things:
 *
 *  - frames: a steady pitch reading about 45 times a second (tuner, input meter)
 *  - plucks: one report per string attack, refined over ~120 ms
 *
 * A pluck is judged from two independent measurements, because beginners leave
 * other strings ringing and a single pitch tracker gets confused by that:
 *
 *  1. the dominant pitch just after the attack (McLeod pitch method)
 *  2. which notes *gained* energy across the attack (spectrum after minus before)
 *
 * Given the app's own output as a reference, that is removed first (see echo.ts).
 */

export const MIN_MIDI = 38;
export const MAX_MIDI = 79;
const HARMONICS = [1, 0.9, 0.75, 0.6, 0.45, 0.35];
/** Halfway between the harmonics. */
const BETWEEN = [0.5, 1.5, 2.5];
const TOP_TONE = 103;
/** The open sixth string, and the highest note that can be mistaken for a bass string. */
const LOWEST_STRING = 40;
const HIGHEST_RIVAL = 68;

export interface PitchFrame {
  type: 'frame';
  /** Audio-clock time of the newest sample. */
  time: number;
  /** Level in dBFS. */
  level: number;
  freq: number | null;
  clarity: number;
  /** Level of the app's own sound at that moment (dBFS). */
  ownLevel: number;
  /** How much of the tone at `freq` could be left over from the app's own sound: 1 is all of it. */
  ownShare: number;
  /** Strength of every note from FAINT_LOW up. */
  notes: Float32Array;
}

export interface Pluck {
  type: 'pluck';
  id: number;
  /** Audio-clock time of the attack itself, not of this report. */
  time: number;
  /** 0, 1, 2: each report hears a longer stretch of the note. */
  stage: number;
  /** True for the last report of this attack. */
  final: boolean;
  /** Dominant pitch as a fractional MIDI number, or null when unclear. */
  pitch: number | null;
  clarity: number;
  level: number;
  /** Level of the app's own sound at that moment (dBFS), as removed from the microphone. */
  ownLevel: number;
  /** Energy gained per MIDI note from MIN_MIDI up, scaled so the largest is 1. */
  gained: number[];
  /** Largest harmonic amplitude ratio (after / before) per MIDI note from MIN_MIDI up. */
  rise: number[];
  /** How strongly every note sounds, new or not, scaled so the strongest is 1. */
  present: number[];
  /** Plain strength per semitone from MIN_MIDI up to TOP_TONE, overtones included, scaled so the strongest is 1. */
  tones: number[];
  /** ... and how much stronger than before the attack. */
  grown: number[];
  /** How much of the sound is new. Near 0: a string was struck that rang just as loudly before. */
  fresh: number;
  /** Extra brightness (dB) still there a moment after the attack. A tick or a tap leaves none. */
  lasting: number;
  /** The pitch has not moved since the report before, as when a string sounds. A voice glides. */
  steady: boolean;
  /** For an attack that hardly made the whole sound louder: the notes that did become louder. */
  faint?: number[];
  /** What the strings that already rang would not have done by themselves. Missing where nobody can tell. */
  news?: News;
}

/** The sound of an attack without the strings that merely rang on. */
export interface News {
  /** Its level next to the whole sound (dB). Near 0: something was struck. Far below: the strings just rang on. */
  level: number;
  /** How much of it each note explains, from MIN_MIDI up to NEWS.top (0 to 1). */
  share: number[];
}

/** The same attack as a pluck of that id, heard as a whole chord. Sent twice, the second time with more certainty. */
export interface Strum {
  type: 'strum';
  id: number;
  time: number;
  final: boolean;
  level: number;
  ownLevel: number;
  /** Strength of the twelve note names, C first. */
  colours: number[];
  faint?: number[];
  /** For a faint attack: brightness (dB) it brought back. Missing where nothing bright can be heard. */
  treble?: number;
  /** A clear attack that was only a knock: its brightness was gone at once. */
  knock?: true;
}

export type DetectorEvent = PitchFrame | Pluck | Strum;

export interface SoundCheck {
  leaks: boolean;
  /** How much of the app's own sound can be removed, in dB. */
  removed: number;
  /** Seconds from playing a sound to hearing it on the microphone. */
  delay: number;
}

/** Attack-to-report delays, and the analysis window ending at each of them. */
const STAGES = [
  { at: 0.05, from: 0.005 },
  { at: 0.08, from: 0.012 },
  { at: 0.12, from: 0.02 },
];

/** Chords need longer looks, because low strings lie only a few Hz apart. */
const CHORD_STAGES = [
  { at: 0.12, from: 0.02 },
  { at: 0.2, from: 0.03 },
];

const ENV_FRAME = 64;
const REFRACTORY = 0.085;
const RING_SECONDS = 0.5;

/**
 * One string plucked while five others ring hardly makes the whole sound louder. Such faint
 * attacks are found note by note instead: one of them suddenly gains, and the others do not.
 */
const FAINT = {
  onset: 5,
  peak: 2.5,
  /** How much louder a note has to become, and still be a moment later. */
  gain: 1.4,
  /** ... and how loud it has to be, compared with the loudest note sounding. */
  share: 0.2,
  /** Blocks (11 ms) to wait before believing it. */
  wait: 3,
  /** Seconds after any attack before a faint one counts. */
  pause: 0.08,
  /** Strings only ring for so long after a clear attack. Without one, it is just noise in the room. */
  ringing: 2.5,
  /** Strings have at least this clarity, or it is noise. Where the last `frames` of the envelope stay within `clear` dB of the room, it takes more. */
  clarity: 0.2,
  clearer: 0.6,
  frames: 16,
  clear: 4,
};
/**
 * A pick brings back the bright overtones that a ringing string loses first. That tells real
 * strokes from low strings beating against each other, and finds strokes on a string that
 * still rings just as loudly.
 */
const BRIGHT = {
  /** Only this high (Hz), where ringing strings have little left. */
  from: 2000,
  /** Envelope frames (2.7 ms) that are measured together. */
  span: 4,
  /** Jump (dB) that is a stroke by itself. */
  onset: 7,
  /** Jump (dB) that confirms a doubtful one, within `patience` frames. */
  confirm: 1.8,
  patience: 7,
  /** Above the background noise, or the jump means nothing. */
  clear: 9,
  /** Below this there is nothing bright to be heard at all. */
  dull: 5,
};
/** Whether a faint stroke across a ringing chord was one: a pick brings brightness back, a chord that rings on only loses it. */
const TREBLE = {
  /** Above the background noise, and above what may be left of the app's own music (dB). */
  clear: 6,
  own: 10,
  /** Gain (dB) that makes it a stroke, and an up-stroke right where one is expected. */
  struck: 0.8,
  light: -0.5,
  /** Sudden gain (dB) that is worth a look while a chord rings. */
  onset: 2,
};
/**
 * A ringing string is predictable: from the stretch before an attack follows how it would have gone on.
 * Whatever differs from that is new, however loud the old sound still is. A string struck again starts
 * anew too, even at the same loudness, because its vibration breaks off and begins from the pick.
 */
const NEWS = {
  /** Below this level (dB, see `News`) nothing was struck. */
  level: -7,
  /**
   * A note that explains this much of the news was struck, or this much more for every dB below `level`.
   * Only the last report hears enough of it to tell.
   */
  share: 0.65,
  purer: 0.035,
  /**
   * Strings that beat against each other are not foreseen perfectly. So where hardly anything became louder,
   * a stroke must also be mostly new or have brought back brightness: `level` plus that gain (dB) is above this.
   */
  faint: -6,
  /** Only low notes, which have enough overtones below `ceiling` (Hz). Those are what gets lost under a chord. */
  top: 57,
  ceiling: 1400,
  /** About so many samples a second are plenty for that. */
  rate: 4000,
  /** Seconds of sound to learn from, at least and at most, and how long before the attack that ends. */
  least: 0.1,
  most: 0.2,
  guard: 0.03,
  /** Attacks found note by note are timed less exactly. */
  faintGuard: 0.045,
  /** Learned numbers per sample. */
  order: 0.25,
  /** How far (Hz) from its exact place an overtone may lie. */
  width: 9,
  /** With less than this besides every second, third or fifth overtone, a higher note was struck. With more halfway between them, a lower one. */
  besides: 0.08,
  /** For that, only tones count of which this much is new. */
  mostly: 0.4,
  /** With more than this at its lowest tone alone it was a knock on the wood. */
  single: 0.65,
};
const NEWS_FFT = 2048;
/**
 * Brightness (dB) of a knock: it fades at once and leaves none behind, or a little when it dropped far.
 * Below `clear` above the app's own brightness nothing can be told.
 */
const KNOCK = { none: 1, fade: 2.5, little: 5, drop: 10, clear: 6 };
const FAINT_WINDOW = 1024;
const FAINT_LOW = 40;
const FAINT_HISTORY = 12;

/** Everything runs at about this rate, half of the usual 48000; nothing above LISTEN_CEILING is needed. */
const RATE = 24000;
const BLOCK = 256;

/** What may be left of the app's own sound after cancelling, relative to the sound itself. */
const ECHO_LEFTOVER_DB = -19;
const ECHO_LEFTOVER = 10 ** (ECHO_LEFTOVER_DB / 20);

/**
 * Small speakers distort the app's high ticks into the listening range. That residue
 * always comes with a far louder burst up high, which a plucked string never has.
 */
const TICK_RESIDUE_DB = -24;

/** Two second-order high-pass filters in a row. */
class HighPass {
  private b0 = 1;
  private a1 = 0;
  private a2 = 0;
  private readonly z = new Float64Array(4);

  /** `f`: cut-off as a fraction of the sample rate. */
  tune(f: number) {
    const w = 2 * Math.PI * f;
    const alpha = Math.sin(w) * Math.SQRT1_2;
    this.b0 = (1 + Math.cos(w)) / 2 / (1 + alpha);
    this.a1 = (-2 * Math.cos(w)) / (1 + alpha);
    this.a2 = (1 - alpha) / (1 + alpha);
  }

  push(x: number) {
    const { z, b0, a1, a2 } = this;
    for (let k = 0; k < 4; k += 2) {
      const y = b0 * x + z[k]!;
      z[k] = -2 * b0 * x - a1 * y + z[k + 1]!;
      z[k + 1] = b0 * x - a2 * y;
      x = y;
    }
    return x;
  }
}

export class Detector {
  /** One sample out of so many is kept: 2 for most sound cards, 4 at 96 kHz. */
  private readonly decimation: number;
  private readonly halfRate: number;
  private readonly ring: Float32Array;
  private readonly echoRing: Float32Array;
  private written = 0; // half-rate samples written to the rings
  private echoUntil = 0; // ... when the app was last heard
  private originFrame: number | null = null;
  private inputFrames = 0;

  private readonly fir: Float32Array;
  private readonly faintTones: Tones;
  private readonly pluckTones: Tones;
  private readonly chordTones: Tones;
  private readonly micLine: Decimator;
  private readonly refLine: Decimator;
  private readonly micBlock = new Float32Array(BLOCK);
  private readonly refBlock = new Float32Array(BLOCK);
  private readonly canceller = new EchoCanceller(BLOCK);
  private refDelay = new Float32Array(1);
  private refDelayAt = 0;
  private recording: { mic: Float32Array; ref: Float32Array }[] | null = null;

  private prevSample = 0;
  private prevEcho = 0;
  private highAcc = 0;
  /** Seconds of recent ticks still possibly in the air. */
  private tickUntil = -1;
  private readonly highBlock = new Float32Array(BLOCK);
  private refHighAcc = 0;
  private envAcc = 0;
  private echoAcc = 0;
  private envCount = 0;
  private readonly env = new Float32Array(64).fill(-120);
  private readonly high = new Float32Array(64).fill(-120);
  private readonly brightMic = new HighPass();
  private readonly brightEcho = new HighPass();
  private brightAcc = 0;
  private brightEchoAcc = 0;
  /** Energy of the bright part in the last frames, and the level of each `BRIGHT.span` of them (dB). */
  private readonly bright = new Float32Array(64);
  private readonly brightLevel = new Float32Array(64).fill(-120);
  private brightFloor = -80;
  private lastLight = -1;
  /** Brightness that may come from the room or from the app itself. */
  private readonly brightDoubt = new Float32Array(64).fill(-120);
  /** An attack that still has to be confirmed. */
  private candidate: { time: number; until: number; strength: number } | null = null;
  private envIndex = 0;
  /** Slowly tracked background level (dB, pre-emphasised), so quiet microphones work too. */
  private floor = -70;

  private nextFrameAt = 0;
  private lastPluck = -1;
  private lastClear = -1;
  private pluckId = 0;
  /** Strength of every note in the last few blocks. */
  private readonly notes: Float32Array[] = [];
  /** The last attack was a faint one, so a clear one may follow closely. */
  private lastWasFaint = false;
  /** A note that seems to gain: decided a few blocks later. */
  private doubt: { before: Float32Array; first: number[]; age: number } | null = null;
  /** `weak`: a single soft string at most, but no strum. */
  private pending: { id: number; time: number; stage: number; chord: number; faint?: number[]; treble?: number | null; knock?: boolean; weak?: boolean; pitch?: number | null; expected?: Float64Array | null }[] = [];
  /** When strings were struck for certain. */
  private readonly strokes: number[] = [];
  private readonly newsFir: Float32Array;
  /** One sample out of so many is enough for the news. */
  private readonly newsStep: number;
  private readonly fft = new FFT(NEWS_FFT);
  private skipping = false;

  constructor(readonly sampleRate: number) {
    this.decimation = Math.max(1, Math.round(sampleRate / RATE));
    this.halfRate = sampleRate / this.decimation;
    this.ring = new Float32Array(Math.ceil(this.halfRate * RING_SECONDS));
    this.echoRing = new Float32Array(this.ring.length);
    this.fir = lowPass(LISTEN_CEILING + 600, 1600, sampleRate);
    this.micLine = new Decimator(this.fir, this.decimation);
    this.refLine = new Decimator(this.fir, this.decimation);
    this.newsStep = Math.max(1, Math.round(this.halfRate / NEWS.rate));
    this.newsFir = lowPass(NEWS.ceiling + 100, 500, this.halfRate);
    this.brightMic.tune(BRIGHT.from / this.halfRate);
    this.brightEcho.tune(BRIGHT.from / this.halfRate);
    const tones = (from: number, to: number, multiples = [1]) =>
      Array.from({ length: to - from + 1 }, (_, i) => multiples.map((h) => h * midiToFreq(from + i))).flat();
    this.faintTones = new Tones(tones(FAINT_LOW, MAX_MIDI, [1, 2, 3]), this.halfRate);
    const multiples = [...HARMONICS.map((_, i) => i + 1), ...BETWEEN];
    this.pluckTones = new Tones([...tones(MIN_MIDI, MAX_MIDI, multiples), ...tones(MIN_MIDI, TOP_TONE)], this.halfRate);
    this.chordTones = new Tones(CHORD_TONES, this.halfRate);
  }

  /**
   * `startFrame` is the audio-clock frame index of `block[0]`.
   * `ref` is what the app itself played during the same frames.
   */
  push(block: Float32Array, startFrame: number, ref?: Float32Array): DetectorEvent[] {
    const events: DetectorEvent[] = [];
    if (this.originFrame === null || startFrame !== this.originFrame + this.inputFrames) {
      // First block, or the stream skipped: restart the clock mapping.
      this.originFrame = startFrame - this.inputFrames;
      // A detector for a new microphone must not give its attacks the numbers of the last one.
      this.pluckId = startFrame;
    }
    for (let i = 0; i < block.length; i++) {
      this.inputFrames++;
      this.refLine.push(ref ? ref[i]! : 0);
      if (this.micLine.push(block[i]!)) this.takeBlock(events);
    }
    return events;
  }

  /** Follows the sound without looking for notes, which takes a fraction of the time. */
  skip(block: Float32Array, startFrame: number, ref?: Float32Array) {
    this.skipping = true;
    this.push(block, startFrame, ref);
    this.skipping = false;
    this.pending = [];
    this.notes.length = 0;
    this.doubt = null;
  }

  /** True once the last sound check no longer fits the room. */
  get roomChanged() {
    return this.canceller.outdated;
  }

  /**
   * Start recording the sound check. Call endSoundCheck once it has faded out.
   * `outputDelay`: seconds the app's sound needs to get out of the speaker, if known to be long.
   */
  beginSoundCheck(outputDelay = 0) {
    this.refDelay = new Float32Array(Math.floor(outputDelay * this.halfRate) + 1);
    this.refDelayAt = 0;
    this.recording = [];
  }

  /** Whether the app's own sound reaches the microphone, and how long it takes to get there. */
  endSoundCheck(): SoundCheck {
    const { leaks, removed, delay } = this.canceller.train(this.recording ?? []);
    this.recording = null;
    return { leaks, removed, delay: (delay + this.refDelay.length - 1) / this.halfRate };
  }

  private takeBlock(events: DetectorEvent[]) {
    this.micBlock.set(this.micLine.low);
    this.highBlock.set(this.micLine.high);
    for (let i = 0; i < BLOCK; i++) {
      this.refHighAcc += this.refLine.high[i]! ** 2;
      const d = this.refDelay;
      d[this.refDelayAt] = this.refLine.low[i]!;
      this.refDelayAt = (this.refDelayAt + 1) % d.length;
      this.refBlock[i] = d[this.refDelayAt]!;
    }
    this.recording?.push({ mic: this.micBlock.slice(), ref: this.refBlock.slice() });
    this.canceller.process(this.micBlock, this.refBlock);
    if (this.refHighAcc / BLOCK > 1e-7) this.tickUntil = this.now + this.refDelay.length / this.halfRate + 0.35;
    this.refHighAcc = 0;
    const { echo } = this.canceller;
    for (let i = 0; i < BLOCK; i++) {
      const x = this.micBlock[i]!;
      const at = this.written % this.ring.length;
      this.ring[at] = x;
      this.echoRing[at] = echo[i]!;
      this.written++;
      if (echo[i] !== 0) this.echoUntil = this.written;

      // Pre-emphasis: a pick attack is bright, a ringing string is not.
      const hp = x - 0.9 * this.prevSample;
      const he = echo[i]! - 0.9 * this.prevEcho;
      this.prevSample = x;
      this.prevEcho = echo[i]!;
      this.envAcc += hp * hp;
      this.echoAcc += he * he;
      this.highAcc += this.highBlock[i]! ** 2;
      this.brightAcc += this.brightMic.push(x) ** 2;
      this.brightEchoAcc += this.brightEcho.push(echo[i]!) ** 2;
      if (++this.envCount === ENV_FRAME) {
        const db = (e: number) => 10 * Math.log10(e / ENV_FRAME + 1e-13);
        this.pushEnvelope(db(this.envAcc), db(this.echoAcc), db(this.highAcc), this.brightAcc / ENV_FRAME, db(this.brightEchoAcc));
        this.brightAcc = 0;
        this.brightEchoAcc = 0;
        this.highAcc = 0;
        this.envAcc = 0;
        this.echoAcc = 0;
        this.envCount = 0;
      }
    }
    if (this.skipping) return;
    this.findFaintAttack();
    this.reportPlucks(events);
    if (this.written >= this.nextFrameAt) {
      this.nextFrameAt = this.written + Math.floor(this.halfRate / 45);
      events.push(this.frame());
    }
  }

  /** Audio-clock time of the newest sample in the ring. */
  private get now() {
    const filterDelay = (this.fir.length - 1) / 2;
    return (this.originFrame! + this.written * this.decimation - filterDelay) / this.sampleRate;
  }

  private pushEnvelope(db: number, echoDb: number, highDb: number, bright: number, brightEchoDb: number) {
    const n = this.env.length;
    this.env[this.envIndex % n] = db;
    const i = this.envIndex++;
    // Digital silence, before the microphone delivers, is not how quiet the room is.
    const silent = db < -125;
    if (!silent) this.floor += db < this.floor ? 0.2 * (db - this.floor) : 0.004;
    const span = BRIGHT.span;
    this.bright[i % n] = bright;
    let sum = 1e-13;
    for (let k = 0; k < span; k++) sum += this.bright[(i - k + n) % n]! / span;
    const level = 10 * Math.log10(sum);
    this.brightLevel[i % n] = level;
    if (!silent) this.brightFloor += level < this.brightFloor ? 0.2 * (level - this.brightFloor) : 0.004;
    this.brightDoubt[i % n] = Math.max(-110, this.brightFloor + TREBLE.clear, brightEchoDb + ECHO_LEFTOVER_DB + TREBLE.own);
    if (i < 30) return;

    // Compare the newest ~5 ms with the average of the 10-45 ms before it.
    const step = ENV_FRAME / this.halfRate;
    const recent = Math.max(db, this.env[(i - 1) % n]!);
    let before = 0;
    const from = Math.ceil(0.01 / step);
    const to = Math.floor(0.045 / step);
    let peak = -200;
    for (let k = from; k <= to; k++) {
      const e = this.env[(i - k + n) % n]!;
      before += e;
      peak = Math.max(peak, e);
    }
    before /= to - from + 1;

    const time = this.envelopeTime(i) - 0.5 * step;
    this.high[i % n] = highDb;
    let residue = -200;
    if (time < this.tickUntil) {
      for (let k = 0; k < 6; k++) residue = Math.max(residue, this.high[(i - k + n) % n]! + TICK_RESIDUE_DB);
    }
    const gate = Math.max(-100, this.floor + 9, echoDb + ECHO_LEFTOVER_DB, residue);

    let brightBefore = -200;
    for (let k = span; k <= span + 18; k++) brightBefore = Math.max(brightBefore, this.brightLevel[(i - k + n) % n]!);
    const jump = level - brightBefore;
    const audible = level > Math.max(-110, this.brightFloor + BRIGHT.clear, brightEchoDb + ECHO_LEFTOVER_DB, residue);
    const quietEnough = this.lastPluck < 0 || time - this.lastPluck > (this.lastWasFaint ? 0.04 : REFRACTORY);
    if (!quietEnough) return;
    if (!this.candidate && recent > gate && recent - Math.max(before, this.floor) > FAINT.onset && recent - peak > FAINT.peak) {
      this.candidate = { time, until: i + BRIGHT.patience, strength: 0 };
    }
    if (this.candidate) this.candidate.strength = Math.max(this.candidate.strength, recent - peak);
    if (audible && jump > BRIGHT.onset) this.attack(this.candidate?.time ?? time);
    else if (this.candidate) {
      // Too soft to have any bright overtones above the noise: benefit of the doubt, if it is clearly louder.
      const dull = Math.max(level, brightBefore) < this.brightFloor + BRIGHT.dull;
      if (jump > BRIGHT.confirm || (dull && this.candidate.strength > 5)) this.attack(this.candidate.time);
      else if (i >= this.candidate.until) {
        // Low strings that ring on beat against each other, and that looks just like a soft pluck.
        const ringing = this.lastClear >= 0 && time - this.lastClear < FAINT.ringing;
        if (dull && !ringing) this.attack(this.candidate.time, true);
        else this.candidate = null;
      }
    } else if (audible && jump > TREBLE.onset && level > this.brightDoubt[i % n]! && this.lastClear >= 0 && time - this.lastClear < FAINT.ringing && time - this.lastLight > REFRACTORY && time - this.lastPluck > (this.lastWasFaint ? 0.04 : REFRACTORY)) {
      // A light stroke across a ringing chord. Which notes it struck, if any can be told, comes later.
      this.lastLight = time;
      this.strokes.push(time);
      this.pending.push({ id: ++this.pluckId, time, stage: STAGES.length - 1, chord: 0, faint: [] });
    }
  }

  private attack(time: number, weak = false) {
    // What began as a light stroke was the first string of this one.
    this.pending = this.pending.filter((p) => p.faint?.length !== 0 || p.chord > 0 || time - p.time > REFRACTORY);
    this.candidate = null;
    this.strokes.push(time);
    this.pending.push({ id: ++this.pluckId, time, stage: 0, chord: 0, weak });
    this.lastPluck = time;
    this.lastWasFaint = false;
    this.lastClear = time;
  }

  private findFaintAttack() {
    const sound = this.faintTones.in(this.latest(FAINT_WINDOW));
    const from = this.written - FAINT_WINDOW;
    const echo = this.echoUntil > from ? this.faintTones.in(this.slice(from, FAINT_WINDOW, this.echoRing)) : null;
    const level = (f: number) => (echo ? Math.max(0, sound(f) - 2 * ECHO_LEFTOVER * echo(f)) : sound(f));
    const now = new Float32Array(MAX_MIDI - FAINT_LOW + 1);
    for (let i = 0; i < now.length; i++) {
      const f = midiToFreq(FAINT_LOW + i);
      now[i] = level(f) + level(2 * f) + 0.7 * level(3 * f);
    }
    const past = this.notes;
    past.push(now);
    if (past.length <= FAINT_HISTORY) return;
    past.shift();
    if (this.lastClear < 0 || this.now - this.lastClear > FAINT.ringing) {
      this.doubt = null;
      return;
    }

    const loudest = Math.max(1e-6, ...now);
    const louder = (before: Float32Array) => {
      const list: number[] = [];
      now.forEach((v, i) => {
        if (v > FAINT.share * loudest && v > FAINT.gain * before[i]!) list.push(i);
      });
      return list;
    };
    if (!this.doubt) {
      const n = FAINT_HISTORY - 1;
      const before = now.map((_, i) => Math.max(past[n - 5]![i]!, past[n - 6]![i]!, past[n - 7]![i]!));
      const first = louder(before);
      if (first.length && !this.hiss()) this.doubt = { before, first, age: 0 };
      return;
    }
    const { before, first } = this.doubt;
    if (++this.doubt.age < FAINT.wait) return;
    this.doubt = null;
    const faint = louder(before);
    // In noise, notes come and go by themselves, but not the same ones twice.
    const best = faint.filter((i) => first.includes(i)).sort((x, y) => now[y]! - before[y]! - now[x]! + before[x]!)[0];
    if (best === undefined) return;
    // The attack lies in the middle of the window in which the note was half way up.
    const half = (now[best]! + before[best]!) / 2;
    let k = past.length - 1;
    while (k > 0 && past[k - 1]![best]! >= half) k--;
    const time = this.now - ((past.length - 1 - k) * BLOCK + FAINT_WINDOW / 2) / this.halfRate;
    const light = this.pending.find((p) => p.faint?.length === 0 && Math.abs(p.time - time) < FAINT.pause);
    if (light) {
      light.faint = faint.map((i) => i + FAINT_LOW);
      light.stage = 0;
      return;
    }
    if (this.lastPluck >= 0 && time - this.lastPluck < FAINT.pause) return;
    this.lastPluck = time;
    this.lastWasFaint = true;
    this.pending.push({ id: ++this.pluckId, time, stage: 0, chord: 0, faint: faint.map((i) => i + FAINT_LOW) });
  }

  /** Is this only the noise of the room, as when the strings are damped? Some note always becomes louder in it. */
  private hiss() {
    let sum = 0;
    for (let k = 1; k <= FAINT.frames; k++) sum += this.env[(this.envIndex - k + this.env.length) % this.env.length]!;
    const quiet = sum / FAINT.frames < this.floor + FAINT.clear;
    return pitchOf(this.latest(2 * FAINT_WINDOW), this.halfRate).clarity < (quiet ? FAINT.clearer : FAINT.clarity);
  }

  /** Brightness (dB) gained by an attack and still there 30 ms later. A tick has dropped far below its own peak by then. */
  private lasting(time: number) {
    const later = this.brightest(time + 0.028, time + 0.045);
    const peak = this.brightest(time, time + 0.02);
    return later < peak - 25 ? 0 : later - this.brightest(time - 0.05, time - 0.008);
  }

  /**
   * A tap on the wood, a key or a foot while a chord rings on. Strings stay bright for a while and
   * bring back what the ringing chord had lost, a knock does neither.
   */
  private knocked(time: number) {
    const peak = this.brightest(time, time + 0.02);
    const later = this.brightest(time + 0.028, time + 0.045);
    const gained = later - this.brightest(time - 0.05, time - 0.008);
    const doubt = this.brightest(time, time + 0.045, this.brightDoubt);
    if (later < doubt && peak < doubt + KNOCK.clear) return false;
    return gained < KNOCK.little && later < peak - (gained < KNOCK.none ? KNOCK.fade : KNOCK.drop);
  }

  /** Brightness (dB) gained around a faint attack, whose time is only roughly known. */
  private treble(time: number): number | undefined {
    const after = this.brightest(time - 0.02, time + 0.045);
    return after > this.brightest(time - 0.02, time + 0.045, this.brightDoubt) ? after - this.brightest(time - 0.07, time - 0.025) : undefined;
  }

  /** Highest level of the bright part between two audio-clock times. */
  private brightest(from: number, to: number, levels = this.brightLevel) {
    const n = this.brightLevel.length;
    let top = -120;
    for (let i = this.envIndex - 1; i > this.envIndex - n && i >= 0; i--) {
      const t = this.envelopeTime(i);
      if (t < from) break;
      if (t <= to) top = Math.max(top, levels[i % n]!);
    }
    return top;
  }

  private envelopeTime(index: number) {
    const filterDelay = (this.fir.length - 1) / 2;
    return (this.originFrame! + index * ENV_FRAME * this.decimation - filterDelay) / this.sampleRate;
  }

  private reportPlucks(events: DetectorEvent[]) {
    for (const p of this.pending) {
      if (this.now >= p.time + 0.05) {
        if (p.faint && p.treble === undefined) {
          p.treble = this.treble(p.time) ?? null;
          if ((p.treble ?? 0) > TREBLE.struck) this.strokes.push(p.time);
        }
        if (!p.faint) p.knock ??= this.knocked(p.time);
      }
      while (p.stage < STAGES.length && this.now >= p.time + STAGES[p.stage]!.at) {
        const guard = p.faint ? NEWS.faintGuard : NEWS.guard;
        if (p.expected === undefined) p.expected = this.expected(p.time - guard);
        const news = p.expected && this.news(p.expected, p.time, STAGES[p.stage]!.at, guard);
        const pluck = this.analysePluck(p.id, p.time, p.stage, p.pitch ?? null);
        events.push({ ...pluck, ...(p.faint ? { faint: p.faint } : {}), ...(news ? { news } : {}) });
        p.pitch = pluck.pitch;
        p.stage++;
      }
      while (p.chord < CHORD_STAGES.length && this.now >= p.time + CHORD_STAGES[p.chord]!.at) {
        const faint = p.faint ?? (p.weak ? [] : undefined);
        events.push({ ...this.analyseStrum(p.id, p.time, p.chord), ...(faint ? { faint } : {}), ...(p.treble == null ? {} : { treble: p.treble }), ...(p.knock ? { knock: true } : {}) });
        p.chord++;
      }
    }
    this.pending = this.pending.filter((p) => p.stage < STAGES.length || p.chord < CHORD_STAGES.length);
  }

  private analyseStrum(id: number, time: number, stage: number): Strum {
    const span = CHORD_STAGES[stage]!;
    const sound = this.window(time + span.from, time + span.at);
    const echo = this.window(time + span.from, time + span.at, this.echoRing);
    const echoing = echo.some((v) => v !== 0);
    const heard = this.chordTones.in(sound);
    const own = echoing ? this.chordTones.in(echo) : null;
    const level = (f: number) => (own ? Math.max(0, heard(f) - ECHO_LEFTOVER * own(f)) : heard(f));
    return {
      type: 'strum',
      id,
      time,
      final: stage === CHORD_STAGES.length - 1,
      level: levelOf(sound),
      ownLevel: echoing ? levelOf(echo) : -120,
      colours: noteColours(level, sound.length / this.halfRate),
    };
  }

  private analysePluck(id: number, time: number, stage: number, earlier: number | null): Pluck {
    const span = STAGES[stage]!;
    const after = this.window(time + span.from, time + span.at);
    const length = after.length / this.halfRate;
    const before = this.window(time - 0.008 - length, time - 0.008);
    const echo = this.window(time + span.from, time + span.at, this.echoRing);
    const fadedEcho = hann(echo);
    const echoing = fadedEcho.some((v) => v !== 0);
    const { freq, clarity } = pitchOf(after, this.halfRate);

    const gained: number[] = [];
    const rise: number[] = [];
    const present: number[] = [];
    let loudest = 1e-9;
    const now = this.pluckTones.in(after);
    const then = this.pluckTones.in(before);
    // Whatever is left of the app's own notes must not count as the guitar's.
    const own = echoing ? this.pluckTones.in(echo) : null;
    let top = 1e-9;
    for (let m = MIN_MIDI; m <= MAX_MIDI; m++) {
      const f0 = midiToFreq(m);
      let sum = 0;
      let odd = 0;
      let even = 0;
      let best = 0;
      let strongest = 0;
      const amps: [number, number][] = [];
      let all = 0;
      let allOdd = 0;
      for (let h = 1; h <= HARMONICS.length; h++) {
        const a = own ? Math.max(0, now(h * f0) - ECHO_LEFTOVER * own(h * f0)) : now(h * f0);
        const b = then(h * f0);
        amps.push([a, b]);
        strongest = Math.max(strongest, a);
        const gain = Math.max(0, a - 0.95 * b) * HARMONICS[h - 1]!;
        sum += gain;
        if (h % 2) odd += gain;
        else even += gain;
        all += a * HARMONICS[h - 1]!;
        if (h % 2) allOdd += a * HARMONICS[h - 1]!;
      }
      for (const [a, b] of amps) if (a > 0.05 * strongest) best = Math.max(best, a / (b + 1e-6));
      // A note an octave too low only explains the even harmonics: mark it down.
      let score = sum * Math.min(1, 0.3 + (1.2 * odd) / (even + 1e-9));
      // A note an octave too high leaves energy unexplained halfway between its harmonics.
      let between = 0;
      let allBetween = 0;
      for (const h of BETWEEN) {
        const a = now(h * f0);
        between += Math.max(0, a - 0.95 * then(h * f0));
        allBetween += a;
      }
      score *= 1 / (1 + (2 * between) / (sum + 1e-9));
      const sound = (all * Math.min(1, 0.3 + (1.2 * allOdd) / (all - allOdd + 1e-9))) / (1 + (2 * allBetween) / (all + 1e-9));
      loudest = Math.max(loudest, sound);
      present.push(sound);
      top = Math.max(top, score);
      gained.push(score);
      rise.push(best);
    }
    const tones: number[] = [];
    const grown: number[] = [];
    for (let m = MIN_MIDI; m <= TOP_TONE; m++) {
      const f = midiToFreq(m);
      const a = Math.max(0, now(f) - (own ? ECHO_LEFTOVER * own(f) : 0));
      tones.push(a);
      grown.push(a / (then(f) + 1e-6));
    }
    const strongestTone = Math.max(1e-9, ...tones);
    const pitch = freq === null ? null : freqToMidi(freq);
    return {
      type: 'pluck',
      id,
      time,
      stage,
      final: stage === STAGES.length - 1,
      pitch,
      clarity,
      level: levelOf(after),
      ownLevel: echoing ? levelOf(fadedEcho) : -120,
      gained: gained.map((g) => g / top),
      rise,
      present: present.map((p) => p / loudest),
      tones: tones.map((t) => t / strongestTone),
      grown,
      fresh: top / loudest,
      lasting: this.lasting(time),
      steady: pitch !== null && earlier !== null && Math.abs(pitch - earlier) < 0.08,
    };
  }

  /** How the strings that ring at a moment would go on by themselves, for as long as an attack is looked at. */
  private expected(time: number): Float64Array | null {
    while (this.strokes.length > 8) this.strokes.shift();
    // Nothing can be learned from the time before or during an earlier stroke.
    const known = Math.min(NEWS.most, ...this.strokes.filter((t) => t < time).map((t) => time - t - 0.02));
    if (known < NEWS.least) return null;
    const past = this.lowBand(time - known, time);
    return continued(past, Math.round(past.length * NEWS.order), Math.ceil((0.15 + NEWS.faintGuard) * (this.halfRate / this.newsStep)));
  }

  /** What an attack added to the strings that rang before it. `expected` starts `guard` seconds before the attack. */
  private news(expected: Float64Array, time: number, at: number, guard: number): News {
    const rate = this.halfRate / this.newsStep;
    const until = time + at - (this.newsFir.length - 1) / 2 / this.halfRate;
    const real = this.lowBand(time - guard, until);
    const from = Math.round((guard + 0.012) * rate);
    const strength = (value: (i: number) => number) => {
      const re = new Float64Array(NEWS_FFT);
      const im = new Float64Array(NEWS_FFT);
      const size = real.length - from;
      for (let i = 0; i < size; i++) re[i] = value(from + i) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / size));
      this.fft.forward(re, im);
      return re.map((v, k) => Math.hypot(v, im[k]!));
    };
    const whole = strength((i) => real[i]!).map((v) => v * v);
    const own = this.lowBand(time - guard, until, this.echoRing);
    const left = own.some((v) => v !== 0) ? strength((i) => own[i]!) : null;
    // A tone that merely stopped is not what was expected either, but it no longer sounds.
    const fresh = strength((i) => real[i]! - expected[i]!).map((v, k) => Math.min(Math.max(0, v - (left ? ECHO_LEFTOVER * left[k]! : 0)) ** 2, whole[k]!));
    const between = (x: Float64Array, low: number, high: number) => {
      let sum = 0;
      for (let k = Math.ceil((low * NEWS_FFT) / rate); k <= (high * NEWS_FFT) / rate; k++) sum += x[k]!;
      return sum;
    };
    const all = between(fresh, 60, NEWS.ceiling) + 1e-12;
    const share: number[] = [];
    for (let m = MIN_MIDI; m <= NEWS.top; m++) {
      const f = midiToFreq(m);
      let sum = 0;
      let first = 0;
      let halfway = 0;
      const besides = [2, 3, 5].map((every) => ({ every, sum: 0 }));
      for (let h = 0.5; h * f < NEWS.ceiling - NEWS.width; h += 0.5) {
        const [low, high] = [h * f - NEWS.width, h * f + NEWS.width];
        const part = between(fresh, low, high) / all;
        // Another string that rings on here was not foreseen perfectly either: that is not a tone of the new note.
        const sure = part * all > NEWS.mostly * between(whole, low, high) ? part : 0;
        if (h % 1) halfway += sure;
        else {
          sum += part;
          if (h === 1) first = part;
          for (const b of besides) if (h % b.every) b.sum += sure;
        }
      }
      const other = besides.some((b) => b.sum < NEWS.besides * sum) || halfway > NEWS.besides * sum;
      share.push(other || first > NEWS.single ? 0 : sum);
    }
    return { level: 10 * Math.log10(all / (between(whole, 60, NEWS.ceiling) + 1e-12)), share };
  }

  /** Only the low notes, at a lower rate. */
  private lowBand(from: number, to: number, ring = this.ring) {
    const fir = this.newsFir;
    const size = Math.round(((to - from) * this.halfRate) / this.newsStep);
    const start = this.written - Math.round((this.now - from) * this.halfRate) - (fir.length - 1) / 2;
    const x = this.slice(start, size * this.newsStep + fir.length, ring);
    const out = new Float64Array(size);
    for (let i = 0; i < size; i++) {
      let sum = 0;
      for (let k = 0; k < fir.length; k++) sum += fir[k]! * x[i * this.newsStep + k]!;
      out[i] = sum;
    }
    return out;
  }

  private frame(): PitchFrame {
    const size = 2048;
    const w = this.latest(size);
    const level = levelOf(w.subarray(size - 1024));
    const { freq, clarity } = level > -80 ? pitchOf(w, this.halfRate, 0.96) : { freq: null, clarity: 0 };
    const echo = this.slice(this.written - size, size, this.echoRing);
    const ownLevel = levelOf(echo.subarray(size - 1024));
    let ownShare = 0;
    if (freq !== null && ownLevel > -100) {
      const tones = new Tones([freq, 2 * freq, 3 * freq], this.halfRate);
      const tone = (x: Float32Array) => {
        const strength = tones.in(x);
        return strength(freq) + strength(2 * freq) + strength(3 * freq);
      };
      ownShare = Math.min(1, (2 * ECHO_LEFTOVER * tone(echo)) / (tone(w) + 1e-9));
    }
    // Room noise alone has no notes, or its flicker would pass for a hammer-on.
    const loud = this.env[(this.envIndex - 1) % this.env.length]! > this.floor + 9;
    const notes = (loud && this.notes.at(-1)) || new Float32Array(MAX_MIDI - FAINT_LOW + 1);
    return { type: 'frame', time: this.now, level, freq, clarity, ownLevel, ownShare, notes };
  }

  private latest(size: number) {
    return this.slice(this.written - size, size);
  }

  /** Half-rate samples between two audio-clock times. */
  private window(from: number, to: number, ring = this.ring) {
    const back = (t: number) => Math.round((this.now - t) * this.halfRate);
    const size = Math.round((to - from) * this.halfRate);
    return this.slice(this.written - back(from), size, ring);
  }

  private slice(start: number, size: number, ring = this.ring) {
    const out = new Float32Array(size);
    const n = ring.length;
    const end = Math.min(start + size, this.written);
    for (let at = Math.max(0, start, this.written - n), next; at < end; at = next) {
      next = Math.min(end, at + n - (at % n));
      out.set(ring.subarray(at % n, (at % n) + next - at), at - start);
    }
    return out;
  }
}

/** The dominant pitch, if it is clear, newly sounding, and backed by at least `minGained` energy. */
function confirmedPitch(p: Pluck, minGained: number): number | null {
  if (p.pitch === null || p.clarity < 0.8) return null;
  const nearest = Math.round(p.pitch);
  const i = nearest - MIN_MIDI;
  if (i < 0 || i >= p.gained.length) return null;
  // The tracker can sit an octave low right after the attack, or on the shared
  // sub-octave of two ringing strings. The gained energy exposes both.
  return p.gained[i]! > minGained && p.rise[i]! >= MIN_RISE && !foreign(p, nearest) ? nearest : null;
}

/** A metronome click over a still-ringing string looks like an attack, but adds no tone. */
const MIN_RISE = 1.2;

/** Far quieter than the app itself: what is left of its own sound after cancelling. */
const leftover = (p: Pluck | Strum) => p.level < p.ownLevel - (p.faint ? 3 : 9);

/** Semitones from a note to its first overtones. */
const OVERTONES = [0, 12, 19, 24, 28, 31];
const SERIES = [...OVERTONES, 34, 36, 38, 40];

/** A faint attack only speaks for notes that became louder themselves, or in one of their overtones. */
const backed = (p: Pluck, midi: number) => !p.faint || OVERTONES.some((o) => p.faint!.includes(midi + o));

/** Less new sound than this, and the attack was a string that already rang. */
const STALE = 0.45;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Which of this note's overtones (1 is the note itself) became louder with the attack. */
function awakened(p: Pluck, midi: number): number[] {
  const loud = OVERTONES.map((o) => p.tones[midi + o - MIN_MIDI] ?? 0);
  const enough = Math.max(0.03, 0.08 * Math.max(...loud));
  return OVERTONES.flatMap((o, k) => (loud[k]! > enough && p.grown[midi + o - MIN_MIDI]! > 1.5 ? [k + 1] : []));
}

/** Only every second or third overtone woke up: then a higher note was struck, not this one. */
const foreign = (p: Pluck, midi: number) => awakened(p, midi).reduce(gcd, 0) > 1;

/** Several overtones woke up that no higher note has in common, so this one was struck even if its own tone is weak. */
const rooted = (p: Pluck, midi: number) => {
  const woke = awakened(p, midi);
  return woke.length >= 3 && woke.reduce(gcd, 0) === 1 && p.gained[midi - MIN_MIDI]! > 0.35 && p.rise[midi - MIN_MIDI]! > 2;
};

/**
 * How strong is what only the lower of two notes can have, next to the higher one?
 * An open string that merely hums along with the note above it leaves little.
 */
function ownShare(p: Pluck, low: number, high: number): number {
  const at = (t: number) => p.tones[t - MIN_MIDI] ?? 0;
  const own = awakened(p, low).map((h) => low + OVERTONES[h - 1]!).filter((t) => !SERIES.some((o) => Math.abs(high + o - t) <= 1));
  return own.reduce((sum, t) => sum + at(t), 0) / Math.max(1e-9, ...[0, 12, 19].map((o) => at(high + o)));
}

/** The note that explains the new sound best. */
function struck(p: Pluck): number | null {
  let best = -1;
  p.gained.forEach((g, i) => {
    if ((best < 0 || g > p.gained[best]!) && !foreign(p, i + MIN_MIDI)) best = i;
  });
  if (best < 0 || p.rise[best]! < MIN_RISE) return null;
  // An overtone can be louder than the note it belongs to.
  for (let low = OVERTONES.length - 1; low > 0; low--) {
    const midi = best + MIN_MIDI - OVERTONES[low]!;
    if (midi >= MIN_MIDI && rooted(p, midi) && ownShare(p, midi, best + MIN_MIDI) > 0.35) return midi;
  }
  return best + MIN_MIDI;
}

/** Was this low string struck for certain, however loud everything still rings? */
export function struckAnew(p: Pluck, midi: number): boolean {
  if (!p.final || !p.news || (p.faint && p.news.level + p.lasting < NEWS.faint)) return false;
  return (p.news.share[midi - MIN_MIDI] ?? 0) > NEWS.share + NEWS.purer * Math.max(0, NEWS.level - p.news.level);
}

/** Could this pluck be the note we are waiting for? */
export function pluckMatches(p: Pluck, midi: number): boolean {
  if (leftover(p)) return false;
  if (struckAnew(p, midi)) return true;
  // Everything sounds the way it would have without a stroke: strings that ring on, or a knock.
  if (p.news && p.news.level < NEWS.level && midi <= NEWS.top) return false;
  if (!backed(p, midi)) return false;
  const i = midi - MIN_MIDI;
  if (i < 0 || i >= p.gained.length) return false;
  // Struck again while it rang just as loudly: nothing new, but this is what sounds.
  if (!p.faint && p.fresh < STALE && p.lasting > 2 && p.present[i]! > 0.95 && p.clarity > 0.6) return true;
  if (p.rise[i]! < MIN_RISE || foreign(p, midi)) return false;
  if (confirmedPitch(p, 0.5) === midi) return true;
  // Ringing strings blur the pitch, but when both measurements still name this note, it was played.
  if (p.pitch !== null && Math.abs(p.pitch - midi) < 0.25 && p.clarity > 0.45 && p.gained[i]! > 0.5 && p.rise[i]! > 2) return true;
  if (confirmedPitch(p, 0.75) !== null) return false;
  // Other strings are ringing over it. The first report is too short to trust energy alone.
  return p.stage > 0 && (p.gained[i]! > 0.92 || rooted(p, midi)) && struck(p) === midi;
}

/** How much of the new sound belongs to this note, 0..1: `gain` is what became louder per semitone from MIN_MIDI up. */
function explained(gain: number[], midi: number): number {
  const own = SERIES.map((o) => midi + o - MIN_MIDI).filter((i) => i < gain.length);
  // Overtones spill over into the semitones beside them. Further up, every semitone is an overtone, which proves nothing.
  const other = gain.filter((_, i) => i <= midi + SERIES.at(-1)! - MIN_MIDI && !own.some((o) => Math.abs(o - i) <= 1));
  const mine = own.map((i) => gain[i]!);
  const sum = mine.reduce((a, g) => a + g, 0);
  return sum ? ((sum / (sum + other.reduce((a, g) => a + g, 0))) * mine.filter((g) => g > 0).length) / own.length : 0;
}

/**
 * A pick brings back overtones that had faded. They must fit this note better than any other string of the
 * `chord` that rings, and not clearly worse than any other note.
 */
function refreshed(p: Pluck, midi: number, chord: number[]): boolean {
  if (p.stage === 0) return false;
  // Where every tone is as strong as the next there is nothing but noise.
  if (p.tones.reduce((sum, t) => sum + t, 0) > 0.3 * p.tones.length) return false;
  const gain = p.tones.map((t, i) => (t < 0.02 ? 0 : t * Math.log2(Math.min(8, Math.max(1, p.grown[i]!)))));
  // Strings beating against each other make single overtones swell, but never the whole sound brighter.
  const swells = [midi, midi + 12].some((m) => p.faint?.includes(m)) && [0, 12].some((o) => p.tones[midi + o - MIN_MIDI]! > 0.04 && p.grown[midi + o - MIN_MIDI]! > 1.5);
  if (p.faint && p.lasting < 1 && !swells) return false;
  // Only every second or third overtone came back: that was a higher note.
  const own = SERIES.map((o) => gain[midi + o - MIN_MIDI] ?? 0);
  const total = own.reduce((a, g) => a + g, 0);
  if ([2, 3].some((k) => own.reduce((a, g, i) => ((i + 1) % k ? a + g : a), 0) <= 0.1 * total)) return false;
  const mine = explained(gain, midi);
  if (mine < 0.2) return false;
  for (let m = LOWEST_STRING; m <= HIGHEST_RIVAL; m++) {
    if (m !== midi && (chord.includes(m) || (m !== midi + 12 && m !== midi + 19)) && explained(gain, m) > mine + (chord.includes(m) ? 0 : 0.15)) return false;
  }
  return true;
}

/**
 * Could this pluck be the note we are waiting for, if its string already rings with that very note because it
 * belongs to the `chord` just strummed? Pitch and loudness prove little then, as they were there before. If
 * `strict`, they are not enough at all.
 */
export function struckAgain(p: Pluck, midi: number, chord: number[], strict: boolean): boolean {
  if (leftover(p)) return false;
  if (struckAnew(p, midi)) return true;
  // Nothing was struck, or nothing of what was belongs to this note: another string did it, or the whole chord.
  if (p.news && midi <= NEWS.top && (p.news.level < NEWS.level || !p.news.share[midi - MIN_MIDI])) return false;
  return refreshed(p, midi, chord) || (!strict && pluckMatches(p, midi));
}

/** Were these strings plucked together? */
export function pinchMatches(p: Pluck, midis: number[]): boolean {
  if (leftover(p) || p.stage === 0 || !midis.every((m) => backed(p, m))) return false;
  const at = (t: number) => p.tones[t - MIN_MIDI] ?? 0;
  const grew = (t: number) => p.grown[t - MIN_MIDI]! > 1.2;
  return midis.every((m) => {
    // Look for the note where the others cannot reach: at the overtones that are only its own.
    const others = midis.filter((o) => o !== m).flatMap((o) => SERIES.map((k) => o + k));
    const own = OVERTONES.map((o) => m + o).filter((t) => t <= TOP_TONE && !others.some((o) => Math.abs(o - t) <= 1));
    if (own[0]! <= m + 12) {
      // A neighbouring note spills over, but then it is louder there. Next to another's overtone nobody can tell.
      const peak = (t: number) => [t - 1, t + 1].every((n) => at(n) <= at(t) || others.some((o) => Math.abs(o - n) <= 1));
      // The knock of a finger on the wood is low too, but it is gone by the last report.
      return own.reduce((sum, t) => sum + (peak(t) && grew(t) ? at(t) : 0), 0) > (p.final ? 0.15 : 0.3);
    }
    const i = m - MIN_MIDI;
    if (p.rise[i]! < MIN_RISE) return false;
    // How loud it sounds tells more than what it gained: next to a string that rang before, anything new gains a lot.
    if (p.present[i]! > 0.13 && p.gained[i]! > 0.05) return true;
    // It may hide in the lower note, but hardly two octaves up, where that one has little left.
    return at(m + 24) > 0.1 && grew(m + 24) && at(m + 24) > 2 * Math.max(at(m + 22), at(m + 26));
  });
}

/** Middle of the stretch of sound a pitch frame was measured from, in seconds before its time. */
const FRAME_LAG = 0.045;

/** Middle of the sound that `PitchFrame.notes` was measured from, in seconds before its time. */
const NOTES_LAG = FAINT_WINDOW / 48000;

/**
 * Did a string change from one note to another without being plucked? Then the old note fades as
 * the new one appears, even while other strings ring louder. `past` holds the last frames, newest last.
 */
export function turned(past: PitchFrame[], from: number, to: number): number | null {
  const now = past.at(-1);
  if (!now || now.level < now.ownLevel + ECHO_LEFTOVER_DB) return null;
  const at = (f: PitchFrame, midi: number) => f.notes[midi - FAINT_LOW] ?? 0;
  // One fret off sounds in `to` as well, but louder in the note beside it.
  const strong = (f: PitchFrame) => at(f, to) > 1.15 * at(f, from) && at(f, to) > 0.12 * Math.max(...f.notes) && at(f, to) > Math.max(at(f, to - 1), at(f, to + 1));
  // Two frames in a row, or it may be a flicker.
  if (!strong(now) || !past.at(-2) || !strong(past.at(-2)!)) return null;
  const recent = past.filter((f) => now.time - f.time < 0.4);
  const before = recent.reduce((a, f) => (at(f, from) > at(a, from) ? f : a));
  if (at(before, from) < 1.15 * at(before, to) || at(now, to) < 1.2 * at(before, to) || at(now, from) > 0.7 * at(before, from)) return null;
  const first = recent.find((f) => f.time > before.time && strong(f))!;
  return first.time - NOTES_LAG;
}

/** The note a string is sounding right now, without a fresh attack: for hammer-ons, pull-offs and slides. */
export function pitchHeld(f: PitchFrame): { midi: number; time: number } | null {
  if (f.freq === null || f.clarity < 0.8 || f.ownShare > 0.5 || f.level < f.ownLevel + ECHO_LEFTOVER_DB) return null;
  const exact = freqToMidi(f.freq);
  return Math.abs(exact - Math.round(exact)) < 0.4 ? { midi: Math.round(exact), time: f.time - FRAME_LAG } : null;
}

/** Could this strum be the chord with these note names? `light`: an up-stroke is expected right now. */
export const strumMatches = (s: Strum, tones: number[], light = false) => !s.knock && !leftover(s) && !partial(s, tones, light) && chordMatches(s.colours, tones);

/**
 * A chord that rings on has not been strummed again, although its notes swell and fade against
 * each other, the more so on a guitar that is a little out of tune. Only a pick brings brightness
 * back. Where nothing bright can be heard, three of its notes must have become louder at once.
 */
function partial(s: Strum, tones: number[], light: boolean) {
  if (!s.faint) return false;
  if (s.treble !== undefined) return s.treble < (light ? TREBLE.light : TREBLE.struck);
  return s.faint.filter((m) => tones.includes(m % 12)).length < 3;
}

/** The plain chord a strum sounded like, if that is clear. */
export const strumHeard = (s: Strum) => (s.faint || s.knock || s.level < s.ownLevel - 3 ? null : chordHeard(s.colours));

/** Best guess at what was actually played, for "that was a D" feedback. */
export function pluckHeard(p: Pluck): number | null {
  // Telling someone they played a wrong note needs better evidence than a match does.
  if (p.faint || p.fresh < STALE || p.level < p.ownLevel - 3) return null;
  const pitch = confirmedPitch(p, 0.75);
  return pitch ?? struck(p);
}

/** The same, if it can only have been a string. Talk, a television and a keyboard are no mistakes of the player. */
export const wrongNote = (p: Pluck) => (p.steady && p.lasting > 1 ? pluckHeard(p) : null);

// ---------------------------------------------------------------------------

/** What `x` has in common with itself `tau` samples later, for the first `count` values of tau. Four take little longer than one. */
function autocorrelation(x: Float32Array, count: number): Float64Array {
  const n = x.length;
  // Silence behind the end, so that all four can run equally far.
  const y = new Float32Array(n + 4);
  y.set(x);
  const out = new Float64Array(count + 3);
  for (let tau = 0; tau < count; tau += 4) {
    let [r0, r1, r2, r3] = [0, 0, 0, 0];
    let [a, b, c] = [y[tau]!, y[tau + 1]!, y[tau + 2]!];
    for (let i = 0, end = n - tau; i < end; i++) {
      const v = y[i]!;
      const d = y[i + tau + 3]!;
      r0 += v * a;
      r1 += v * b;
      r2 += v * c;
      r3 += v * d;
      a = b;
      b = c;
      c = d;
    }
    out.set([r0, r1, r2, r3], tau);
  }
  return out;
}

/** McLeod pitch method: normalised autocorrelation, first strong peak wins. */
export function pitchOf(x: Float32Array, rate: number, firstPeak = 0.9): { freq: number | null; clarity: number } {
  const n = x.length;
  const minTau = Math.floor(rate / 1100);
  const maxTau = Math.min(Math.floor(rate / 68), Math.floor(n * 0.62));
  let energy = 0;
  for (let i = 0; i < n; i++) energy += x[i]! * x[i]!;
  if (energy / n < 1e-10) return { freq: null, clarity: 0 };

  const nsdf = new Float32Array(maxTau + 2);
  const r = autocorrelation(x, nsdf.length);
  let m = 2 * energy;
  for (let tau = 0; tau <= maxTau + 1; tau++) {
    if (tau > 0) m -= x[tau - 1]! ** 2 + x[n - tau]! ** 2;
    nsdf[tau] = m > 1e-12 ? (2 * r[tau]!) / m : 0;
  }

  // Collect the highest point of every positive lobe after the first zero crossing.
  const peaks: number[] = [];
  let tau = 1;
  while (tau < maxTau && nsdf[tau]! > 0) tau++;
  while (tau < maxTau) {
    while (tau < maxTau && nsdf[tau]! <= 0) tau++;
    let best = -1;
    while (tau < maxTau && nsdf[tau]! > 0) {
      if (tau >= minTau && (best < 0 || nsdf[tau]! > nsdf[best]!)) best = tau;
      tau++;
    }
    if (best > 0) peaks.push(best);
  }
  if (!peaks.length) return { freq: null, clarity: 0 };
  const max = Math.max(...peaks.map((p) => nsdf[p]!));
  if (max < 0.5) return { freq: null, clarity: max };
  const pick = peaks.find((p) => nsdf[p]! >= firstPeak * max)!;

  const a = nsdf[pick - 1]!;
  const b = nsdf[pick]!;
  const c = nsdf[pick + 1]!;
  const curve = a - 2 * b + c;
  const shift = curve !== 0 ? (0.5 * (a - c)) / curve : 0;
  return { freq: rate / (pick + Math.max(-1, Math.min(1, shift))), clarity: Math.min(1, b) };
}

/** How a sound made of fading tones would go on: linear prediction with Burg's method. */
export function continued(x: Float64Array, order: number, length: number): Float64Array {
  const n = x.length;
  const ahead = x.slice();
  const back = x.slice();
  let c = new Float64Array(order + 1);
  c[0] = 1;
  for (let m = 1; m <= order; m++) {
    let both = 0;
    let energy = 1e-20;
    for (let i = m; i < n; i++) {
      both += ahead[i]! * back[i - 1]!;
      energy += ahead[i]! ** 2 + back[i - 1]! ** 2;
    }
    const k = (-2 * both) / energy;
    const next = c.slice();
    for (let i = 1; i <= m; i++) next[i] = c[i]! + k * c[m - i]!;
    c = next;
    for (let i = n - 1; i >= m; i--) {
      const a = ahead[i]!;
      const b = back[i - 1]!;
      ahead[i] = a + k * b;
      back[i] = b + k * a;
    }
  }
  const out = new Float64Array(n + length);
  out.set(x);
  for (let i = n; i < out.length; i++) {
    let sum = 0;
    for (let k = 1; k <= order; k++) sum -= c[k]! * out[i - k]!;
    out[i] = sum;
  }
  return out.subarray(n);
}

function levelOf(x: Float32Array) {
  let e = 0;
  for (let i = 0; i < x.length; i++) e += x[i]! * x[i]!;
  return 10 * Math.log10(e / x.length + 1e-12);
}

/** Low-pass filter that keeps every second sample, a block at a time. */
class Decimator {
  /** What it lets through, and what it takes away from the samples it keeps. */
  readonly low = new Float64Array(BLOCK);
  readonly high = new Float64Array(BLOCK);
  /** The end of the block before, and then the new one. */
  private readonly line: Float32Array;
  private at: number;

  constructor(
    private readonly fir: Float32Array,
    private readonly every: number,
  ) {
    this.line = new Float32Array(fir.length - 1 + BLOCK * every);
    this.at = fir.length - 1;
  }

  /** True when that completes a block. */
  push(x: number) {
    this.line[this.at++] = x;
    if (this.at < this.line.length) return false;
    this.filter();
    this.line.copyWithin(0, BLOCK * this.every);
    this.at = this.fir.length - 1;
    return true;
  }

  private filter() {
    const { fir, line, low, high, every } = this;
    const mid = (fir.length - 1) / 2;
    // Four results in one pass take little longer than one.
    for (let i = 0; i < BLOCK; i += 4) {
      let [a, b, c, d] = [0, 0, 0, 0];
      for (let k = 0, p = (i + 1) * every - 1; k < fir.length; k++, p++) {
        const h = fir[k]!;
        a += h * line[p]!;
        b += h * line[p + every]!;
        c += h * line[p + 2 * every]!;
        d += h * line[p + 3 * every]!;
      }
      low.set([a, b, c, d], i);
    }
    for (let i = 0; i < BLOCK; i++) high[i] = line[(i + 1) * every - 1 + mid]! - low[i]!;
  }
}

import { describe, expect, it } from 'vitest';
import { Detector, pluckMatches, type Pluck, type SoundCheck } from '../src/audio/detector';
import { renderPluck } from '../src/audio/pluck';
import { renderBand, renderClick, renderSoundCheck } from '../src/audio/sounds';
import { parseChart, parseChords } from '../src/course/chart';
import { Session } from '../src/game/session';

/**
 * Plays charts through a simulated laptop: the app's clicks and band leave a small
 * speaker, bounce around a room and arrive at the microphone together with the guitar.
 */
const SR = 48000;
const DELAY = 0.045;

function noise(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function room(x: Float32Array, gain: number, delay: number, seed = 3) {
  const rand = noise(seed);
  const taps: [number, number][] = [[0, 1]];
  for (let i = 0; i < 36; i++) {
    const t = 0.002 + 0.11 * rand();
    taps.push([Math.floor(t * SR), (rand() < 0.5 ? -1 : 1) * 0.35 * Math.exp(-t / 0.035)]);
  }
  const speaker = new Float32Array(x.length);
  let hp = 0;
  for (let i = 0; i < x.length; i++) {
    hp += 0.022 * (x[i]! - hp); // small speakers lose the bass ...
    const v = x[i]! - hp;
    speaker[i] = v - 0.06 * v * v * v; // ... and distort a little
  }
  const out = new Float32Array(x.length);
  const late = Math.floor(delay * SR);
  for (const [t, a] of taps) for (let i = late + t; i < x.length; i++) out[i]! += a * gain * speaker[i - late - t]!;
  return out;
}

interface Scene {
  chart: string;
  chords?: string;
  bpm: number;
  guitar: number;
  leak: number;
  playing?: boolean;
  /** Extra delay of the whole guitar in seconds, as with an unmeasured sound path. */
  late?: number;
  /** The laptop is moved halfway through. */
  moved?: boolean;
  /** The system volume is changed by this factor halfway through. */
  volume?: number;
  /** The microphone is muted or unplugged halfway through. */
  muted?: boolean;
  /** Noise in the room during the sound check only. */
  chatter?: number;
  /** Seconds from the app to the microphone, and what the browser says about it. */
  delay?: number;
  outputDelay?: number;
}

function perform({ chart: source, chords, bpm, guitar, leak, playing = true, late = 0, moved = false, volume = 1, muted = false, chatter = 0, delay = DELAY, outputDelay = 0 }: Scene) {
  const chart = parseChart(source);
  const spb = 60 / bpm;
  const zero = 2.2 + 4 * spb;
  const length = Math.ceil((zero + chart.beats * spb + 1) * SR);
  const app = new Float32Array(length);
  const add = (x: Float32Array, at: number, gain: number) => {
    const o = Math.floor(at * SR);
    for (let i = 0; i < x.length && o + i < length; i++) app[o + i]! += x[i]! * gain;
  };
  add(renderSoundCheck(SR), 0.2, 1);
  const [accent, plain] = [renderClick(SR, true), renderClick(SR, false)];
  for (let b = -4; b < chart.beats; b++) add(b % 4 ? plain : accent, zero + b * spb, 0.7);
  if (chords) add(renderBand(parseChords(chords), spb, SR), zero, 0.7);

  const mic = room(app, leak, delay);
  if (moved) mic.set(room(app, leak, delay + 0.001, 8).subarray(length >> 1), length >> 1);
  for (let i = length >> 1; i < length; i++) mic[i]! *= volume;
  const rand = noise(9);
  for (let i = 0; i < length; i++) mic[i]! += (rand() - 0.5) * (i < 2.05 * SR ? 0.0006 + chatter : 0.0006);
  if (playing) {
    chart.notes.forEach((n, i) => {
      const next = chart.notes.slice(i + 1).find((m) => m.string === n.string);
      const at = zero + n.beat * spb + DELAY + late + (rand() - 0.5) * 0.07;
      const x = renderPluck(n.midi, SR, 2.5, { seed: i + 1, brightness: 0.3 + 0.4 * rand() });
      const stop = next ? (next.beat - n.beat) * spb - 0.045 : 9;
      const o = Math.floor(at * SR);
      const g = guitar * (0.6 + 0.4 * rand());
      for (let k = 0; k < x.length && o + k < length; k++) {
        const past = k / SR - stop;
        mic[o + k]! += x[k]! * g * (past > 0 ? Math.exp(-past / 0.006) : 1);
      }
    });
  }

  if (muted) mic.fill(0, length >> 1);

  let wrong = 0;
  const session = new Session(chart, 'beat', bpm, { hit() {}, miss() {}, wrong: () => wrong++, finish() {} });
  const detector = new Detector(SR);
  let stray = 0;
  let check: SoundCheck | null = null;
  detector.beginSoundCheck(outputDelay);
  for (let i = 0; i + 512 <= length; i += 512) {
    const now = (i + 512) / SR;
    if (!check && now > 2.05) check = detector.endSoundCheck();
    for (const e of detector.push(mic.subarray(i, i + 512), i, app.subarray(i, i + 512))) {
      if (e.type !== 'pluck' || e.time < 2.1) continue;
      if (!playing && chart.notes.some((n) => pluckMatches(e as Pluck, n.midi))) stray++;
      session.pluck(e, e.time - zero - delay);
    }
    session.seek(now - zero - delay, 0);
  }
  return { hits: session.notes.filter((n) => n.state === 'hit').length, total: chart.notes.length, wrong, stray, check: check!, roomChanged: detector.roomChanged };
}

const OPEN_STRINGS = { chart: 'G3 G3 G3 G3 | B3 B3 B3 B3 | E4 E4 E4 E4 | B3- G3-', bpm: 60 };
const TUNE = {
  chart: 'E4 E4 F4 G4 | G4 F4 E4 D4 | D4 E4_ F4_ E4 C4 | C4 D4 G3-',
  chords: 'C G G:2 C:2 Am:1 D7:1 G:2',
  bpm: 80,
};

/** Accompaniment and tune share most of their notes. */
const SONG = { chart: 'C3 G3 C4 E4 | G3 B3 D4 G3 | A3 C4 E4 A3 | C3 E3 G3 C4 | G3 D4 B3 G3 | A3 E4 C4 A3', chords: 'C G Am C G Am', bpm: 90 };

describe('own sound against the guitar', () => {
  it.each([
    ['headphones', 0],
    ['quiet speakers', 0.05],
    ['loud speakers', 0.5],
  ])('catches open strings with the click on %s', (_, leak) => {
    const r = perform({ ...OPEN_STRINGS, guitar: 0.12, leak });
    expect(r).toMatchObject({ hits: r.total, wrong: 0 });
  });

  it('works with a very quiet microphone', () => {
    const r = perform({ ...OPEN_STRINGS, guitar: 0.01, leak: 0 });
    expect(r.hits).toBe(r.total);
  });

  it.each([
    ['quiet', 0.05],
    ['loud', 0.4],
  ])('catches the melody over the band on %s speakers', (_, leak) => {
    const r = perform({ ...TUNE, guitar: 0.12, leak });
    expect(r.hits).toBeGreaterThanOrEqual(r.total - 1);
    expect(r.wrong).toBeLessThanOrEqual(1);
  });

  it.each([2.5, 0.3])('copes with the volume being changed by %f halfway', (volume) => {
    const r = perform({ ...TUNE, guitar: 0.12, leak: 0.2, volume });
    expect(r.hits).toBeGreaterThanOrEqual(r.total - 1);
  });

  it.each([0.12, 0.3])('does not take a guitar as loud as %f for a change in the room', (guitar) => {
    expect(perform({ ...TUNE, guitar, leak: 0.3 }).roomChanged).toBe(false);
  });

  it('notices that the laptop was moved', () => {
    expect(perform({ ...SONG, guitar: 0, leak: 0.5, playing: false, moved: true }).roomChanged).toBe(true);
  });

  it.each([
    ['click only', { ...OPEN_STRINGS }],
    ['band', { ...TUNE }],
    ['band, microphone muted halfway', { ...TUNE, muted: true }],
  ])('never scores the app playing by itself: %s', (_, scene) => {
    const r = perform({ ...scene, guitar: 0, leak: 0.5, playing: false });
    expect({ hits: r.hits, wrong: r.wrong, stray: r.stray }).toEqual({ hits: 0, wrong: 0, stray: 0 });
  });

  it('notices headphones, where nothing leaks', () => {
    const r = perform({ ...OPEN_STRINGS, guitar: 0.12, leak: 0 });
    expect(r.check.leaks).toBe(false);
  });

  it('knows speakers from headphones although somebody talks louder than the brush sound', () => {
    expect(perform({ ...OPEN_STRINGS, guitar: 0, leak: 0.1, playing: false, chatter: 0.04 }).check).toMatchObject({ leaks: true });
    for (const chatter of [0.0006, 0.04]) expect(perform({ ...OPEN_STRINGS, guitar: 0, leak: 0, playing: false, chatter }).check).toMatchObject({ leaks: false });
  });

  it('learns the way through a wireless speaker that was connected later', () => {
    const { check } = perform({ ...OPEN_STRINGS, guitar: 0, leak: 0.3, playing: false, delay: 0.3, outputDelay: 0.22 });
    expect(check.leaks).toBe(true);
    expect(Math.abs(check.delay - 0.3)).toBeLessThan(0.004);
  });

  it('measures the sound delay of speakers by itself', () => {
    const r = perform({ ...OPEN_STRINGS, guitar: 0, leak: 0.3, playing: false });
    expect(r.check.leaks).toBe(true);
    expect(Math.abs(r.check.delay - DELAY)).toBeLessThan(0.004);
  });
});

import { describe, expect, it } from 'vitest';
import { continued, Detector, MIN_MIDI, pinchMatches, pluckHeard, pluckMatches, turned, wrongNote, type DetectorEvent, type PitchFrame, type Pluck } from '../src/audio/detector';
import { renderPluck } from '../src/audio/pluck';
import { freqToMidi } from '../src/music';

const SR = 48000;

function run(signal: Float32Array, block = 512, start = 0, rate = SR) {
  const d = new Detector(rate);
  const events: DetectorEvent[] = [];
  for (let i = 0; i + block <= signal.length; i += block) events.push(...d.push(signal.subarray(i, i + block), start + i));
  return events;
}

/** Group reports by attack, and answer "did any report of this attack match?" */
function attacks(events: DetectorEvent[]) {
  const map = new Map<number, Pluck[]>();
  for (const e of events) if (e.type === 'pluck') map.set(e.id, [...(map.get(e.id) ?? []), e]);
  return [...map.values()];
}

function mix(length: number, parts: { at: number; x: Float32Array; gain?: number }[], noise = 0.0008) {
  const out = new Float32Array(Math.floor(length * SR));
  let s = 12345;
  for (let i = 0; i < out.length; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    out[i] = ((s / 0x7fffffff) * 2 - 1) * noise;
  }
  for (const { at, x, gain = 0.3 } of parts) {
    const o = Math.floor(at * SR);
    for (let i = 0; i < x.length && o + i < out.length; i++) out[o + i]! += x[i]! * gain;
  }
  return out;
}

const pluck = (m: number, seconds = 2, seed = 1) => renderPluck(m, SR, seconds, { seed });

/** A wood-tick metronome leaking from the speakers into the microphone. */
function click() {
  const x = new Float32Array(SR * 0.03);
  for (let i = 0; i < x.length; i++) x[i] = Math.sin((2 * Math.PI * 3400 * i) / SR) * Math.exp(-i / (SR * 0.004));
  return x;
}

describe('tuner frames', () => {
  it.each([40, 45, 50, 55, 59, 64])('reads open string %i within 4 cents', (m) => {
    const frames = run(mix(1.2, [{ at: 0.1, x: pluck(m) }])).filter((e) => e.type === 'frame' && e.time > 0.4);
    expect(frames.length).toBeGreaterThan(20);
    for (const f of frames) {
      if (f.type !== 'frame') continue;
      expect(f.freq).not.toBeNull();
      expect(Math.abs(freqToMidi(f.freq!) - m) * 100).toBeLessThan(4);
    }
  });
});

describe('wrong notes', () => {
  /** A buzz of many overtones that glides like a spoken syllable, or stays. */
  const buzz = (from: number, to: number) => {
    const x = new Float32Array(SR * 0.3);
    for (let i = 0, phase = 0; i < x.length; i++) {
      phase += (from + ((to - from) * i) / x.length) / SR;
      for (let h = 1; h <= 12; h++) x[i]! += (Math.sin(2 * Math.PI * h * phase) / h) * 0.2 * Math.min(1, i / 400) * Math.min(1, (x.length - i) / 2000);
    }
    return x;
  };
  const told = (x: Float32Array) => attacks(run(mix(1.2, [{ at: 0.4, x }]))).map((reports) => wrongNote(reports.at(-1)!)).filter((m) => m !== null);

  it('are told when a string sounds, not when somebody talks', () => {
    expect(told(pluck(57))).toEqual([57]);
    expect(told(buzz(130, 110))).toEqual([]);
    expect(told(buzz(110, 128))).toEqual([]);
  });

  it('are not told for a key of the computer', () => {
    expect(told(click())).toEqual([]);
  });
});

describe('ringing strings', () => {
  const arpeggio = [48, 52, 55, 60, 64, 60, 55, 52];

  it('hears every string of a picked chord while the others ring on', () => {
    const parts = arpeggio.map((m, i) => ({ at: 0.3 + i * 0.3, x: pluck(m, 2.5, i + 1), gain: 0.15 }));
    const found = attacks(run(mix(4, parts)));
    const heard = arpeggio.filter((m, i) => {
      const near = found.filter(([p]) => Math.abs(p!.time - (0.3 + i * 0.3)) < 0.06);
      return near.some((reports) => reports.some((p) => pluckMatches(p, m)));
    });
    // Around one in fifteen gets lost under neighbours that ring louder.
    expect(heard.length).toBeGreaterThanOrEqual(7);
  });

  it('numbers the strokes on when another microphone takes over', () => {
    const signal = mix(3, [0.3, 1.3, 2.3].map((at) => ({ at, x: pluck(64, 0.9) })));
    const numbers = [0, 5 * SR].flatMap((start) => attacks(run(signal, 512, start)).map(([p]) => p!.id));
    expect(numbers.length).toBeGreaterThanOrEqual(6);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it('hears the same from a sound card that runs at 96 kHz', () => {
    const signal = mix(4, arpeggio.map((m, i) => ({ at: 0.3 + i * 0.3, x: pluck(m, 2.5, i + 1), gain: 0.15 })));
    // The same sound in twice as many samples: the new ones lie halfway between the old.
    const fine = Float32Array.from({ length: signal.length * 2 }, (_, i) => (signal[i >> 1]! + (signal[(i + 1) >> 1] ?? 0)) / 2);
    const heard = (events: DetectorEvent[]) => attacks(events).map((reports) => pluckHeard(reports.at(-1)!));
    expect(heard(run(fine, 1024, 0, SR * 2))).toEqual(heard(run(signal)));
  });

  it('does not take a chord that rings on for new notes', () => {
    const parts = [40, 47, 52, 55, 59, 64].map((m, i) => ({ at: 0.3 + i * 0.012, x: pluck(m, 3, i + 1), gain: 0.12 }));
    const later = attacks(run(mix(3, parts))).filter(([p]) => p!.time > 0.5);
    expect(later.filter(([p]) => !p!.faint)).toHaveLength(0);
    expect(later.every((reports) => pluckHeard(reports.at(-1)!) === null)).toBe(true);
  });

  it('does not hear notes in the hiss that is left when the strings are damped', () => {
    const x = pluck(45, 0.5);
    for (let i = 0; i < 1920; i++) x[x.length - 1 - i]! *= i / 1920;
    const later = attacks(run(mix(3, [{ at: 0.3, x }]))).filter(([p]) => p!.time > 0.9);
    const heard = Array.from({ length: 37 }, (_, i) => 40 + i).filter((m) => later.some((reports) => reports.some((p) => pluckMatches(p, m))));
    expect(heard).toEqual([]);
  });
});

describe('a bass note between strums', () => {
  const CHORDS: Record<string, number[]> = {
    G: [43, 47, 50, 55, 59, 67],
    C: [48, 52, 55, 60, 64],
    D: [50, 57, 62, 66],
    Em: [40, 47, 52, 55, 59, 64],
    A: [45, 52, 57, 61, 64],
  };
  const cases: [string, number][] = [['G', 43], ['G', 50], ['C', 48], ['C', 52], ['D', 50], ['Em', 40], ['Em', 47], ['Em', 52], ['A', 45], ['A', 52]];

  /** A strum, and 0.7 s later one low string while the others ring on. */
  const play = (chord: string, midi: number | null, seed: number, gain = 0.15) => {
    const strum = CHORDS[chord]!.map((m, k) => ({ at: 0.3 + k * 0.012, x: pluck(m, m === midi ? 0.7 - k * 0.012 : 1.3, seed + k), gain: 0.15 }));
    return mix(1.6, midi === null ? strum : [...strum, { at: 1, x: pluck(midi, 0.6, seed + 50), gain }]);
  };
  const heard = (signal: Float32Array, midi: number) => attacks(run(signal)).some(([p, ...more]) => Math.abs(p!.time - 1) < 0.1 && [p!, ...more].some((r) => pluckMatches(r, midi)));

  it.each(cases)('hears a string of %s (%i) struck again, although it still rings', (chord, midi) => {
    for (const seed of [10, 20, 30, 40]) expect(heard(play(chord, midi, seed), midi), `seed ${seed}`).toBe(true);
  });

  it.each(cases)('hears it played softly, too: %s (%i)', (chord, midi) => {
    for (const seed of [10, 30]) expect(heard(play(chord, midi, seed, 0.1), midi), `seed ${seed}`).toBe(true);
  });

  it.each(cases)('does not count a note of %s (%i) that nobody played', (chord, midi) => {
    for (const played of [null, midi + 1, midi + 12, ...CHORDS[chord]!.filter((m) => m < 54 && m !== midi).slice(0, 1)]) {
      expect(heard(play(chord, played, 10), midi), `played ${played}`).toBe(false);
    }
  });

  it('foresees how ringing strings go on', () => {
    const tone = (f: number, fade: number, i: number) => Math.sin((2 * Math.PI * f * i) / 4000 + f) * Math.exp(-i / (4000 * fade));
    // Two of these beat against each other: their sum swells and fades without anyone touching a string.
    const strings = Float64Array.from({ length: 1200 }, (_, i) => tone(98, 1, i) + 0.7 * tone(147, 0.6, i) + 0.5 * tone(294, 0.4, i) + 0.5 * tone(297, 0.5, i));
    const next = continued(strings.slice(0, 800), 200, 400);
    const energy = (x: Float64Array) => x.reduce((a, v) => a + v * v, 0);
    expect(energy(next.map((v, i) => v - strings[800 + i]!))).toBeLessThan(0.01 * energy(strings.slice(800)));
  });
});

describe('plucks', () => {
  it('finds each note of a melody once, on time, and at the right pitch', () => {
    const melody = [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62, 55];
    // One melody string at a time rings until the next note on it.
    const parts = melody.map((m, i) => ({ at: 0.3 + i * 0.5, x: pluck(m, 0.55, i + 1) }));
    // Faint attacks are only hints for the game: they never count as a note on their own.
    const found = attacks(run(mix(9, parts))).filter((reports) => !reports[0]!.faint);
    expect(found.length).toBe(melody.length);
    found.forEach((reports, i) => {
      expect(Math.abs(reports[0]!.time - (0.3 + i * 0.5))).toBeLessThan(0.012);
      expect(reports.some((r) => pluckMatches(r, melody[i]!))).toBe(true);
      expect(pluckHeard(reports.at(-1)!)).toBe(melody[i]);
    });
  });

  it('hears a new note while louder strings keep ringing', () => {
    const parts = [
      { at: 0.2, x: pluck(64, 3, 1), gain: 0.35 },
      { at: 0.7, x: pluck(60, 3, 2), gain: 0.25 },
      { at: 1.2, x: pluck(55, 3, 3), gain: 0.25 },
      { at: 1.7, x: pluck(62, 3, 4), gain: 0.25 },
    ];
    const found = attacks(run(mix(3, parts)));
    expect(found.length).toBe(4);
    [64, 60, 55, 62].forEach((m, i) => expect(found[i]!.some((r) => pluckMatches(r, m))).toBe(true));
  });

  it('rejects neighbouring frets, neighbouring strings and octaves', () => {
    for (const m of [55, 59, 60, 62, 64, 65, 67]) {
      const [reports] = attacks(run(mix(1, [{ at: 0.2, x: pluck(m) }])));
      for (const wrong of [m - 12, m - 5, m - 2, m - 1, m + 1, m + 2, m + 5, m + 12]) {
        expect(reports!.some((r) => pluckMatches(r, wrong)), `${m} accepted as ${wrong}`).toBe(false);
      }
    }
  });

  it('does not mistake a metronome click over a ringing string for a new pluck', () => {
    const parts = [
      { at: 0.2, x: pluck(64, 4) },
      { at: 0.95, x: click(), gain: 0.15 },
      { at: 1.7, x: click(), gain: 0.15 },
    ];
    const found = attacks(run(mix(2.5, parts)));
    expect(found[0]!.some((r) => pluckMatches(r, 64))).toBe(true);
    for (const reports of found.slice(1)) expect(reports.some((r) => pluckMatches(r, 64))).toBe(false);
  });

  it('accepts a softer repeat of a ringing note', () => {
    const parts = [
      { at: 0.2, x: pluck(64, 0.79, 1), gain: 0.4 },
      { at: 1.0, x: pluck(64, 2, 2), gain: 0.14 },
    ];
    const found = attacks(run(mix(2, parts)));
    expect(found.length).toBe(2);
    expect(found[1]!.some((r) => pluckMatches(r, 64))).toBe(true);
  });

  it('stays quiet in a noisy room', () => {
    expect(attacks(run(mix(3, [], 0.004)))).toHaveLength(0);
  });
});

describe('two strings plucked together', () => {
  /** A last report in which only the notes named here sound, are new and have overtones. */
  const report = (o: { present: Record<number, number>; gained: Record<number, number>; tones: Record<number, number> }): Pluck => {
    const list = (values: Record<number, number>, n = 42) => Array.from({ length: n }, (_, i) => values[i + MIN_MIDI] ?? 0);
    return { type: 'pluck', id: 1, time: 1, stage: 2, final: true, pitch: null, clarity: 0.5, level: -20, ownLevel: -120, gained: list(o.gained), present: list(o.present), rise: list({}).map(() => 5), tones: list(o.tones, 66), grown: list({}, 66).map(() => 5), fresh: 1, lasting: 10, steady: true };
  };

  it('hears a soft finger two octaves above the thumb', () => {
    expect(pinchMatches(report({ present: { 43: 1, 67: 0.17 }, gained: { 43: 1, 67: 0.17 }, tones: { 43: 1, 55: 0.6, 67: 0.4 } }), [43, 67])).toBe(true);
  });

  it('hears a soft finger one octave above the thumb by its high overtones', () => {
    expect(pinchMatches(report({ present: { 55: 1, 67: 0.08 }, gained: { 55: 1, 67: 0.07 }, tones: { 55: 1, 67: 0.2, 74: 0.4, 79: 0.2, 91: 0.17, 93: 0.03 } }), [55, 67])).toBe(true);
  });

  it('is not fooled by the thumb alone on a string that still rang', () => {
    expect(pinchMatches(report({ present: { 43: 1, 67: 0.08 }, gained: { 43: 1, 67: 0.45 }, tones: { 43: 1, 55: 0.6, 67: 0.2 } }), [43, 67])).toBe(false);
  });

  it('does not take the knock of the finger for the thumb', () => {
    const knock = Float32Array.from({ length: SR * 0.12 }, (_, i) => Math.sin((2 * Math.PI * 110 * i) / SR) * Math.exp(-i / (SR * 0.015)));
    const heard = (parts: { at: number; x: Float32Array; gain?: number }[]) => attacks(run(mix(1.6, parts))).flat().some((p) => pinchMatches(p, [45, 64]));
    expect(heard([{ at: 1, x: knock, gain: 0.2 }, { at: 1, x: pluck(64) }])).toBe(false);
    expect(heard([{ at: 1, x: pluck(45) }, { at: 1.003, x: pluck(64) }])).toBe(true);
  });
});

describe('a note that changes without a pluck', () => {
  /** Fret 5 rings, then the string sounds `to`. Neighbouring semitones blur into each other. */
  const frames = (to: number): PitchFrame[] =>
    Array.from({ length: 12 }, (_, k) => {
      const sounds = k < 6 ? 60 : to;
      const notes = Float32Array.from({ length: 40 }, (_, i) => [1, 0.6, 0.1][Math.abs(i + 40 - sounds)] ?? 0);
      return { type: 'frame', time: k * 0.022, level: -20, freq: null, clarity: 0, ownLevel: -120, ownShare: 0, notes };
    });

  it('hears a hammer-on, but not one that lands a fret beside it', () => {
    expect(turned(frames(62), 60, 62)).not.toBeNull();
    expect(turned(frames(63), 60, 62)).toBeNull();
    expect(turned(frames(61), 60, 62)).toBeNull();
  });
});

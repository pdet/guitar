import { describe, expect, it, vi } from 'vitest';
import { MAX_MIDI, MIN_MIDI, type PitchFrame, type Pluck, type Strum } from '../src/audio/detector';
import { chordTones } from '../src/audio/strum';
import { parseChart, parseChords } from '../src/course/chart';
import { MODULE_1 } from '../src/course/module1';
import { Session } from '../src/game/session';
import { strumChart } from '../src/import/arrange';

let id = 0;
const pluck = (midi: number, time = 0, final = true): Pluck => {
  const bins = MAX_MIDI - MIN_MIDI + 1;
  const at = (v: number, rest: number) => Array.from({ length: bins }, (_, i) => (i === midi - MIN_MIDI ? v : rest));
  return { type: 'pluck', id: ++id, time, stage: 2, final, pitch: midi, clarity: 0.98, level: -20, ownLevel: -120, gained: at(1, 0.05), rise: at(20, 1), present: at(1, 0.05), tones: at(1, 0.05), grown: at(20, 1), fresh: 1, lasting: 10, steady: true };
};
/** The notes of the chords, counted from C. */
const G = [7, 11, 2];
const D = [2, 6, 9];
const strum = (tones: number[]): Strum => ({ type: 'strum', id: ++id, time: 0, final: true, level: -20, ownLevel: -120, colours: Array.from({ length: 12 }, (_, i) => (tones.includes(i) ? 1 : 0.05)) });
const events = () => ({ hit: vi.fn(), miss: vi.fn(), wrong: vi.fn(), finish: vi.fn() });

describe('course', () => {
  it('has readable charts with full bars, and backing chords of the same length', () => {
    for (const lesson of MODULE_1) {
      for (const step of lesson.steps) {
        if (step.kind !== 'play') continue;
        const chart = parseChart(step.chart);
        expect(chart.notes.length).toBeGreaterThan(0);
        if (step.chords) {
          const beats = parseChords(step.chords).reduce((n, c) => n + c.beats, 0);
          expect(beats, `${lesson.id}: ${step.title}`).toBe(chart.beats);
        }
      }
    }
  });

  it('teaches every note before the song needs it', () => {
    const known = new Set<number>();
    for (const lesson of MODULE_1.slice(0, -1)) {
      for (const s of lesson.steps) if (s.kind === 'play') parseChart(s.chart).notes.forEach((n) => known.add(n.midi));
    }
    const song = MODULE_1.at(-1)!.steps.find((s) => s.kind === 'play')!;
    if (song.kind !== 'play') throw new Error('unreachable');
    for (const n of parseChart(song.chart).notes) expect(known.has(n.midi)).toBe(true);
  });
});

describe('beat mode', () => {
  const chart = parseChart('E4 E4 F4 G4');

  it('grades by timing and finishes with stars', () => {
    const e = events();
    const s = new Session(chart, 'beat', 60, e);
    s.pluck(pluck(64), 0.02);
    s.pluck(pluck(64), 1.1);
    s.pluck(pluck(65), 1.75);
    s.pluck(pluck(67), 3.0);
    s.seek(4.6, 0);
    expect(e.hit.mock.calls.map(([n]) => n.grade)).toEqual(['perfect', 'good', 'ok', 'perfect']);
    expect(e.finish).toHaveBeenCalledOnce();
    expect(s.result()).toMatchObject({ hits: 4, accuracy: 1, stars: 3 });
  });

  it('reports a wrong note but lets the player fix it in time', () => {
    const e = events();
    const s = new Session(chart, 'beat', 60, e);
    s.pluck(pluck(65), -0.1);
    s.pluck(pluck(64), 0.15);
    expect(e.hit).toHaveBeenCalledOnce();
    s.seek(0.7, 0);
    expect(e.wrong).not.toHaveBeenCalled();
    s.pluck(pluck(60), 1);
    s.seek(1.7, 0);
    expect(e.wrong).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), 60);
  });

  it('only calls a miss after late detector reports had time to arrive', () => {
    const e = events();
    const s = new Session(chart, 'beat', 60, e);
    s.seek(0.45, 0.05);
    expect(e.miss).not.toHaveBeenCalled();
    s.seek(0.6, 0.05);
    expect(e.miss).toHaveBeenCalledOnce();
  });

  it('corrects a wrong sound delay on its own and gives the missed notes back', () => {
    const long = parseChart('E4 F4 G4 F4 | E4 F4 G4 F4 | E4 F4 G4 F4');
    const e = { ...events(), aligned: vi.fn() };
    const s = new Session(long, 'beat', 60, e);
    long.notes.forEach((n, i) => {
      const at = n.beat + 0.41 + (i % 3) * 0.02;
      s.seek(at, 0);
      s.pluck(pluck(n.midi, at), at);
    });
    s.seek(13, 0);
    expect(e.aligned).toHaveBeenCalledOnce();
    expect(e.aligned.mock.calls[0]![0]).toBeCloseTo(0.43, 1);
    expect(s.result().hits).toBe(12);
  });

  it('is not kept from it by light strokes that name no note', () => {
    const long = parseChart('E4 F4 G4 F4 | E4 F4 G4 F4 | E4 F4 G4 F4');
    const e = { ...events(), aligned: vi.fn() };
    const s = new Session(long, 'beat', 60, e);
    for (const n of long.notes) {
      s.pluck(pluck(n.midi, n.beat + 0.43), n.beat + 0.43);
      s.pluck({ ...pluck(50, n.beat + 0.7), faint: [] }, n.beat + 0.7);
    }
    expect(e.aligned).toHaveBeenCalledOnce();
  });

  it('does not mistake a sloppy player for a sound delay', () => {
    const long = parseChart('E4 F4 G4 F4 | E4 F4 G4 F4 | E4 F4 G4 F4');
    const e = { ...events(), aligned: vi.fn() };
    const s = new Session(long, 'beat', 60, e);
    long.notes.forEach((n, i) => s.pluck(pluck(n.midi, n.beat), n.beat + [-0.2, 0.05, 0.25, -0.1][i % 4]!));
    expect(e.aligned).not.toHaveBeenCalled();
  });

  it('tells a note played too early or too late from one that was never played', () => {
    const e = events();
    const s = new Session(parseChart('E4 F4 G4 F4 | E4 F4 G4 F4'), 'beat', 60, e);
    const play = (midi: number, at: number) => {
      s.seek(at, 0);
      s.pluck(pluck(midi), at);
    };
    // F a little late, G not at all, the second F early, the second E so late that it was given up already.
    play(64, 0);
    play(65, 1.4);
    play(65, 2.6);
    play(64, 4.6);
    s.seek(5.2, 0);
    expect(e.miss.mock.calls.map(([n, off]) => [n.id, off && Number(off.toFixed(1))])).toEqual([[1, 0.4], [2, undefined], [3, -0.4], [4, undefined], [4, 0.6]]);
  });

  it('tells an early or late strum, too', () => {
    const e = events();
    const s = new Session(parseChart('[G] [D] [G] [D]'), 'beat', 60, e);
    // G late, D early, the second G so late that it was given up already.
    for (const [chord, at] of [[G, 0.4], [D, 0.6], [G, 2.6]] as const) {
      s.seek(at, 0);
      s.strum(strum(chord), at);
    }
    expect(e.miss.mock.calls.map(([n, off]) => [n.id, off && Number(off.toFixed(1))])).toEqual([[0, 0.4], [1, -0.4], [2, undefined], [2, 0.6]]);
  });

  it('says nothing about time after what does not show it', () => {
    const e = events();
    const s = new Session(parseChart('[G] E3 [D] [G]'), 'beat', 75, e);
    // One string of a strum is not the E to come, and a half heard strum may still turn into another chord.
    s.pluck(pluck(52), 0.3);
    s.strum({ ...strum(G), final: false }, 0.4);
    // G instead of D is a wrong chord, not an early G.
    s.seek(1.6, 0);
    s.strum(strum(G), 1.6);
    // The last one was in time, only the report comes late.
    s.seek(3, 0);
    s.strum(strum(G), 2.45);
    expect(e.miss.mock.calls.map(([n, off]) => [n.id, off])).toEqual([[0, undefined], [1, undefined], [3, undefined]]);
    expect(e.wrong.mock.calls.map(([n, heard]) => [n.id, heard])).toEqual([[2, 'G']]);
  });

  it('does not take a stroke that counted, or its echo, for one that was left out', () => {
    const e = events();
    const s = new Session(parseChart('[G]_ [G]_ [G]_ [G]_ [G]- | [D]='), 'beat', 80, e);
    for (const at of [0, 0.375, 1.125]) {
      s.seek(at + 0.2, 0);
      s.strum(strum(G), at);
      s.strum(strum(G), at + 0.1);
    }
    s.seek(1.5, 0);
    expect(e.hit).toHaveBeenCalledTimes(3);
    expect(e.miss.mock.calls).toEqual([[expect.objectContaining({ id: 2 }), undefined]]);
  });

  describe('strums', () => {
    const pattern = parseChart('[G] [G]_ [G]^_ r_ [G]^_ [G]_ [G]^_ | [C] [C]_ [C]^_ r_ [C]^_ [C]_ [C]^_ | [D] [D]_ [D]^_ r_ [D]^_ [D]_ [D]^_');
    const run = (late: number, pace = 1) => {
      const e = { ...events(), aligned: vi.fn() };
      const s = new Session(pattern, 'beat', 90, e);
      pattern.notes.forEach((n, i) => {
        const at = ((n.beat * 60) / 90) * pace + late + (i % 3) * 0.01;
        s.seek(at, 0);
        s.strum({ ...strum(chordTones(n.chord!)), time: at }, at);
      });
      s.seek(20, 0);
      return { aligned: e.aligned.mock.calls.map(([x]) => x as number), hits: s.result().hits };
    };

    it('that all arrive late move the ruler as well', () => {
      const { aligned, hits } = run(0.24);
      expect(aligned).toHaveLength(1);
      expect(aligned[0]).toBeCloseTo(0.25, 1);
      // One or two were taken for the stroke after before that was clear.
      expect(hits).toBeGreaterThan(pattern.notes.length - 3);
    });

    it('of a player who rushes are not taken for the stroke before', () => {
      expect(run(-0.12)).toEqual({ aligned: [], hits: pattern.notes.length });
    });

    it('of a player who drags are not taken for a delay', () => {
      expect(run(0, 1.03).aligned).toEqual([]);
    });
  });

  it('takes a faint brush for an up-stroke only in the swing of a pattern', () => {
    const ups = (first: boolean, late: number) => {
      const s = new Session(parseChart('[G]_ [G]^_ r r r'), 'beat', 60, events());
      if (first) s.strum(strum(G), 0);
      s.strum({ ...strum(G), faint: [67], treble: 0 }, 0.5 + late);
      return s.notes[1]!.state;
    };
    expect(ups(true, 0.05)).toBe('hit');
    expect(ups(false, 0.05)).toBe('pending');
    expect(ups(true, 0.15)).toBe('pending');
  });

  it('counts one pluck for one note only', () => {
    const e = events();
    const s = new Session(parseChart('E4_ E4_ r r r'), 'beat', 180, e);
    const p = pluck(64);
    s.pluck(p, 0.08);
    s.pluck(p, 0.08);
    expect(e.hit).toHaveBeenCalledOnce();
  });
});

describe('a detector that falls behind', () => {
  const chart = parseChart('E4 E4 F4 G4');
  /** The detector says: this far I have listened. */
  const frame = (time: number): PitchFrame => ({ type: 'frame', time, level: -60, freq: null, clarity: 0, ownLevel: -120, ownShare: 0, notes: new Float32Array(40) });
  const listening = (source = chart, bpm = 60) => {
    const e = events();
    const s = new Session(source, 'beat', bpm, e);
    s.heard = -Infinity;
    return { e, s };
  };
  /** The clock runs from `from` to `to` while the detector is `lag` behind it. */
  const run = (s: Session, from: number, to: number, lag: number) => {
    for (let t = from; t <= to; t += 0.02) {
      s.listen(frame(t - lag), 0);
      s.seek(t, 0);
    }
  };

  it('misses nothing that it has not listened to yet', () => {
    const { e, s } = listening();
    run(s, -2, 3, 2.5);
    expect(e.miss).toHaveBeenCalledTimes(1);
    s.pluck(pluck(64), 1.02);
    run(s, 3, 4, 2.5);
    expect(e.miss).toHaveBeenCalledTimes(1);
    expect(s.notes.map((n) => n.state)).toEqual(['missed', 'hit', 'pending', 'pending']);
  });

  it('shows the notes to come, not the ones that wait for a verdict', () => {
    const { s } = listening();
    run(s, -2, 2.6, 2.5);
    expect(s.target?.id).toBe(0);
    expect(s.ahead.map((n) => n.id)).toEqual([3]);
  });

  it('calls a miss at the same moment as ever when it keeps up', () => {
    const called: number[] = [];
    for (const heard of [Infinity, -Infinity]) {
      const e = events();
      const s = new Session(chart, 'beat', 60, e);
      s.heard = heard;
      let next = -1;
      for (let t = -1; !e.miss.mock.calls.length; t += 0.001) {
        // A report every 32 ms, each of them 45 ms old.
        if (heard < Infinity && t >= next) {
          s.listen(frame(t - 0.045), 0);
          next = t + 0.032;
        }
        s.seek(t, 0.03);
        if (e.miss.mock.calls.length) called.push(t);
      }
    }
    expect(called[1]).toBe(called[0]);
  });

  it('decides the last stroke before the piece ends', () => {
    const { e, s } = listening(parseChart('E4 E4 E4 E4_ E4_'), 180);
    run(s, -1, 1.52, 0.05);
    expect(e.finish).not.toHaveBeenCalled();
    s.pluck(pluck(64), 1.3);
    s.seek(1.53, 0);
    expect(e.finish).toHaveBeenCalledOnce();
    const silent = listening(parseChart('E4 E4 E4 E4_ E4_'), 180);
    run(silent.s, -1, 3, 0.05);
    expect(silent.e.miss).toHaveBeenCalledTimes(5);
    expect(silent.e.finish).toHaveBeenCalledOnce();
  });

  it('ends only when it has caught up', () => {
    const { e, s } = listening();
    run(s, -2, 5, 2.5);
    expect(e.finish).not.toHaveBeenCalled();
    s.pluck(pluck(67), 3);
    run(s, 5, 8, 2.5);
    expect(e.finish).toHaveBeenCalledOnce();
    expect(s.result()).toMatchObject({ hits: 1, total: 4, unheard: 0 });
  });

  it('ends without a detector that has died, and blames nobody', () => {
    const { e, s } = listening();
    s.pluck(pluck(64), 0);
    run(s, -2, 1.7, 0.05);
    for (let t = 1.7; t < 5; t += 0.02) s.seek(t, 0);
    expect(e.finish).toHaveBeenCalledOnce();
    expect(e.miss).toHaveBeenCalledOnce();
    expect(s.result()).toMatchObject({ hits: 1, total: 2, unheard: 2, accuracy: 0.5 });
  });

  it('leaves out what was due while nobody listened, but still counts what it heard', () => {
    const long = parseChart('E4 E4 E4 E4 | E4 E4 E4 E4');
    const { e, s } = listening(long);
    run(s, -2, 2, 0.05);
    s.pluck(pluck(64), 2);
    // Everything from 2 to 5.3 is passed over.
    run(s, 5.35, 9, 0.05);
    expect(s.notes.map((n) => n.state)).toEqual(['missed', 'missed', 'hit', 'unheard', 'unheard', 'unheard', 'missed', 'missed']);
    expect(e.miss).toHaveBeenCalledTimes(4);
    expect(s.result()).toMatchObject({ hits: 1, total: 5, unheard: 3 });
  });

  it('does not rate a run with more than a quarter unheard', () => {
    const rated = (from: number) => {
      const { s } = listening(parseChart('E4 E4 E4 E4 | E4 E4 E4 E4'));
      run(s, -2, 1, 0.05);
      run(s, from, 9, 0.05);
      return s.result();
    };
    expect(rated(2.2)).toMatchObject({ unheard: 2, rated: true });
    expect(rated(3.2)).toMatchObject({ unheard: 3, rated: false });
  });

  it('waits for the late notes after it has corrected the sound delay', () => {
    const long = parseChart('E4 F4 G4 F4 | E4 F4 G4 F4 | E4 F4 G4 F4');
    const e = { ...events(), aligned: vi.fn() };
    const s = new Session(long, 'beat', 120, e);
    s.heard = -Infinity;
    let next = 0;
    for (let t = -2; t < 8; t += 0.01) {
      // Every note arrives 0.4 s late and is reported 0.12 s after that.
      const note = long.notes[next];
      if (note && t >= note.beat / 2 + 0.52) {
        s.pluck(pluck(note.midi, note.beat / 2 + 0.4), note.beat / 2 + 0.4);
        next++;
      }
      s.listen(frame(t - 0.02), 0);
      s.seek(t, 0);
    }
    expect(e.aligned).toHaveBeenCalledOnce();
    expect(s.result().hits).toBe(12);
  });
});

describe('a bass note on a string that rings from the strum before', () => {
  const chart = parseChart('{G} [G] s4 r r');
  const TONES = 66;
  /** Overtones of the open D string (midi 50): how strong, and how much louder than before. */
  const again = (time: number, lasting: number, faint: number[], overtones: Record<number, [number, number]>): Pluck => {
    const p = { ...pluck(50, time), pitch: null, clarity: 0.4, gained: Array(TONES).fill(0.3), rise: Array(TONES).fill(1), fresh: 0.2, lasting, faint, tones: Array(TONES).fill(0.01), grown: Array(TONES).fill(1) };
    for (const [midi, [tone, grown]] of Object.entries(overtones)) [p.tones[+midi - MIN_MIDI], p.grown[+midi - MIN_MIDI]] = [tone, grown];
    return p;
  };
  // The string's own tone is not louder than before, only the overtones that had faded come back.
  const plucked = () => again(1, 5, [68], { 50: [0.5, 0.7], 62: [0.9, 1.1], 69: [0.5, 1.8], 74: [0.5, 3], 78: [0.4, 2.5], 81: [0.2, 2] });
  const swelling = () => again(1, -1.8, [78], { 50: [0.5, 1], 62: [0.8, 0.9], 69: [0.6, 1.2], 74: [0.2, 2.1], 78: [0.5, 1.9], 81: [0.2, 1.3] });
  const otherString = () => again(1, 5, [59], { 50: [0.5, 1], 62: [0.8, 0.9], 69: [0.6, 1], 74: [0.2, 1], 59: [0.6, 3], 71: [0.8, 3], 78: [0.5, 2.5], 83: [0.4, 4] });

  it('counts when its overtones come back', () => {
    const e = events();
    new Session(chart, 'beat', 60, e).pluck(plucked(), 1);
    expect(e.hit).toHaveBeenCalledOnce();
  });

  it('does not count when an overtone merely swells, or another string of the chord was struck', () => {
    const e = events();
    const s = new Session(chart, 'beat', 60, e);
    s.pluck(swelling(), 1);
    s.pluck(otherString(), 1);
    expect(e.hit).not.toHaveBeenCalled();
  });

  it('moves note-by-note mode on when plucked, but not when the chord only swells', () => {
    const e = events();
    const s = new Session(chart, 'wait', 60, e);
    const colours = Array.from({ length: 12 }, (_, i) => ([2, 7, 11].includes(i) ? 1 : 0.02));
    s.strum({ type: 'strum', id: ++id, time: 0, final: true, level: -20, ownLevel: -120, colours }, 0);
    for (let i = 0; i < 50; i++) s.advance(0.1);
    expect(s.beat).toBe(1);
    s.pluck(swelling(), 1);
    s.pluck(plucked(), 2);
    expect(s.target).toBeUndefined();
  });

  /** What the detector says about the sound the ringing strings would not have made by themselves. */
  const news = (level: number, share: number) => ({ level, share: Array.from({ length: 20 }, (_, i) => (i === 50 - MIN_MIDI ? share : 0)) });
  const hits = (mode: 'beat' | 'wait', p: Pluck) => {
    const e = events();
    const s = new Session(chart, mode, 60, e);
    const colours = Array.from({ length: 12 }, (_, i) => ([2, 7, 11].includes(i) ? 1 : 0.02));
    s.strum({ type: 'strum', id: ++id, time: 0, final: true, level: -20, ownLevel: -120, colours }, 0);
    for (let i = 0; mode === 'wait' && i < 50; i++) s.advance(0.1);
    s.pluck(p, 1);
    return s.notes[1]!.state === 'hit';
  };

  it.each(['beat', 'wait'] as const)('counts when most of what is new belongs to it, but not when strings merely beat (%s)', (mode) => {
    // Neither its pitch nor its overtones say anything.
    const sound = (lasting: number) => again(1, lasting, [78], { 50: [0.5, 1], 62: [0.8, 0.9] });
    expect(hits(mode, { ...sound(2), news: news(-4, 0.8) })).toBe(true);
    expect(hits(mode, { ...sound(-0.5), news: news(-3, 0.8) }), 'a dull thumb').toBe(true);
    expect(hits(mode, { ...sound(-2), news: news(-6, 0.8) }), 'beating strings').toBe(false);
  });

  it.each(['beat', 'wait'] as const)('does not count when the whole chord was struck instead (%s)', (mode) => {
    expect(hits(mode, { ...plucked(), news: news(-0.5, 0.5) })).toBe(true);
    expect(hits(mode, { ...plucked(), news: news(-0.5, 0) })).toBe(false);
    expect(hits(mode, { ...plucked(), news: news(-9, 0.5) }), 'nothing new at all').toBe(false);
  });

  it('needs more than pitch and loudness to move on by itself', () => {
    const p = { ...pluck(50, 1), tones: Array(TONES).fill(0.01), grown: Array(TONES).fill(1) };
    expect(hits('beat', p)).toBe(true);
    expect(hits('wait', p)).toBe(false);
  });

  it('does not take the end of a slow strum for the note after it', () => {
    expect(hits('wait', { ...plucked(), time: 0.2 })).toBe(false);
  });
});

describe('wait mode', () => {
  it('accepts the right note as soon as it is in view, without counting early noise as a mistake', () => {
    const e = events();
    const s = new Session(parseChart('E4 F4 r r'), 'wait', 60, e);
    s.pluck(pluck(67), 0);
    expect(e.wrong).not.toHaveBeenCalled();
    s.pluck(pluck(64, 1), 0);
    expect(e.hit).toHaveBeenCalledOnce();
  });

  it('takes a faint repeat of a low note only if the string was struck for certain', () => {
    const e = events();
    const s = new Session(parseChart('6/0 6/0 r r'), 'wait', 60, e);
    s.pluck(pluck(40, 1), 0);
    for (let i = 0; i < 100; i++) s.advance(0.1);
    const faint = (time: number, level: number, share: number): Pluck => ({ ...pluck(40, time), faint: [40], news: { level, share: Array.from({ length: 20 }, (_, i) => (i === 40 - MIN_MIDI ? share : 0)) } });
    s.pluck(faint(1.02, -1, 0.85), 0); // the first stroke, heard twice
    s.pluck(faint(2, -12, 0.7), 0);
    s.pluck(faint(2, -3, 0.4), 0);
    expect(e.hit).toHaveBeenCalledOnce();
    s.pluck(faint(2, -3, 0.85), 0);
    expect(e.hit).toHaveBeenCalledTimes(2);
  });

  it('accepts a clear stroke for a note that is asked for but still far off, and no faint one', () => {
    const e = events();
    const s = new Session(parseChart('r- r E4 | [G]='), 'wait', 60, e);
    s.pluck({ ...pluck(64), faint: [64] }, 0);
    expect(e.hit).not.toHaveBeenCalled();
    s.pluck(pluck(64), 0);
    expect(e.hit).toHaveBeenCalledOnce();
    s.strum({ ...strum(G), time: 1 }, 1);
    expect(e.hit).toHaveBeenCalledTimes(2);
  });

  it('holds at the note until it is played', () => {
    const e = events();
    const s = new Session(parseChart('E4 F4 r r'), 'wait', 60, e);
    for (let i = 0; i < 100; i++) s.advance(0.1);
    expect(s.beat).toBe(0);
    s.pluck(pluck(67), 0);
    expect(e.wrong).toHaveBeenCalledOnce();
    expect(s.beat).toBe(0);
    s.pluck(pluck(64, 5), 0);
    expect(e.hit).toHaveBeenCalledOnce();
    for (let i = 0; i < 100; i++) s.advance(0.1);
    expect(s.beat).toBe(1);
    s.pluck(pluck(65, 9), 0);
    for (let i = 0; i < 100; i++) s.advance(0.1);
    expect(e.finish).toHaveBeenCalledOnce();
    expect(s.result()).toMatchObject({ hits: 2, accuracy: 0.5 });
  });

  it('does not scold for a note repeated because the credit came late', () => {
    const e = events();
    const s = new Session(parseChart('E4 F4 r r'), 'wait', 60, e);
    const until = (from: number, to: number) => {
      for (let t = from; t < to; t += 0.1) s.advance(0.1, t);
    };
    until(0, 13.1);
    s.pluck(pluck(64, 10), 0);
    expect(e.hit).toHaveBeenCalledOnce();
    until(13.1, 15);
    s.pluck(pluck(64, 12), 0);
    s.pluck(pluck(64, 12.8), 0);
    expect(e.wrong).not.toHaveBeenCalled();
    s.pluck(pluck(64, 14.8), 0);
    expect(e.wrong).toHaveBeenCalledOnce();
  });

  it('lets a failed hammer-on be tried again without calling the first note wrong', () => {
    const e = events();
    const s = new Session(parseChart('3/5 h3/7 r r', { meter: 4, position: 5 }), 'wait', 60, e);
    for (let i = 0; i < 40; i++) s.advance(0.1);
    s.pluck(pluck(60, 4), 0);
    for (let i = 0; i < 20; i++) s.advance(0.1);
    s.pluck(pluck(60, 6), 0);
    expect(e.wrong).not.toHaveBeenCalled();
    s.pluck(pluck(64, 7), 0);
    expect(e.wrong).toHaveBeenCalledOnce();
  });

  it('says so when only the thumb of a pinch was heard, without counting it as a mistake', () => {
    const e = events();
    const s = new Session(parseChart('5/3+1/0 r r r'), 'wait', 60, e);
    for (let i = 0; i < 40; i++) s.advance(0.1);
    s.pluck(pluck(48, 4), 0);
    expect(e.wrong).toHaveBeenCalledWith(expect.objectContaining({ id: 0 }), 48);
    expect(s.notes[0]!.wrongTries).toBe(0);
  });

  it('does not take the tail of a hammered note for a mistake', () => {
    const e = events();
    const s = new Session(parseChart('3/5 h3/7 2/5 r', { meter: 4, position: 5 }), 'wait', 60, e);
    const zero = 30; // the audio clock runs since the page was opened
    s.pluck(pluck(60, zero), 0);
    for (let i = 0; i < 20; i++) s.advance(0.1, zero + i * 0.05);
    s.sounding(62, zero + 1, zero);
    s.sounding(62, zero + 1.02, zero);
    expect(e.hit).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 10; i++) s.advance(0.02, zero + 1.05 + i * 0.02);
    s.pluck(pluck(62, zero + 1), 1);
    expect(e.wrong).not.toHaveBeenCalled();
  });

  it('lets the player strike the string again before the hammer-on', () => {
    const e = events();
    const s = new Session(parseChart('3/5 h3/7 p3/5 2/5', { meter: 4, position: 5 }), 'wait', 60, e);
    s.pluck(pluck(60, 1), 0);
    for (let i = 0; i < 40; i++) s.advance(0.1, 1 + i * 0.1);
    s.pluck(pluck(60, 5), 0);
    expect(e.wrong).not.toHaveBeenCalled();
    s.pluck(pluck(59, 6), 0);
    expect(e.wrong).toHaveBeenCalledOnce();
  });

  it('counts every stroke of a fast hand, and a slow stroke only once', () => {
    const play = (times: number[]) => {
      const e = events();
      const s = new Session(strumChart('dudududu', 4, ['G', 'G']), 'wait', 80, e);
      let now = 0;
      for (const t of times) {
        s.advance(t - now, t);
        now = t;
        const heard = { ...strum(G), time: t };
        // Every strum is reported twice.
        s.strum({ ...heard, final: false }, t);
        s.strum(heard, t);
      }
      return e.hit.mock.calls.length;
    };
    expect(play([2, 2.23, 2.46, 2.69])).toBe(4);
    expect(play([2, 2.09, 2.18, 2.27])).toBe(1);
  });
});

describe('strum difficulty', () => {
  it.each([
    ['Easy', 0.4, 0.25], ['Medium', 0.32, 0.2], ['Hard', 0.192, 0.12],
  ] as const)('accepts early and late chords within the %s window', (difficulty, slow, fast) => {
    for (const [bpm, limit] of [[60, slow], [150, fast]] as const) {
      for (const sign of [-1, 1]) {
        const s = new Session(parseChart('[G] [D] [G] [D]'), 'beat', bpm, events(), false, difficulty);
        s.strum(strum(G), sign * (limit + 0.001));
        expect(s.notes[0]!.state).toBe('pending');
        s.strum(strum(G), sign * (limit - 0.001));
        expect(s.notes[0]!.state).toBe('hit');
      }
    }
  });

  it.each(['Easy', 'Medium', 'Hard'] as const)('leaves plucks and wait mode unchanged on %s', (difficulty) => {
    const s = new Session(parseChart('E3 [G] [D] [G]'), 'beat', 60, events(), false, difficulty);
    s.pluck(pluck(52), 0.3);
    expect(s.notes[0]!.state).toBe('hit');
    const wait = new Session(parseChart('[G] [D] [G] [D]'), 'wait', 60, events(), false, difficulty);
    wait.strum(strum(G), 12);
    expect(wait.notes[0]!.state).toBe('hit');
  });
});

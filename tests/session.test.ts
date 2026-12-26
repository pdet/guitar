import { describe, expect, it, vi } from 'vitest';
import { MAX_MIDI, MIN_MIDI, type Pluck, type Strum } from '../src/audio/detector';
import { parseChart, parseChords } from '../src/course/chart';
import { MODULE_1 } from '../src/course/module1';
import { Session } from '../src/game/session';

let id = 0;
const pluck = (midi: number, time = 0, final = true): Pluck => {
  const bins = MAX_MIDI - MIN_MIDI + 1;
  const at = (v: number, rest: number) => Array.from({ length: bins }, (_, i) => (i === midi - MIN_MIDI ? v : rest));
  return { type: 'pluck', id: ++id, time, stage: 2, final, pitch: midi, clarity: 0.98, level: -20, ownLevel: -120, gained: at(1, 0.05), rise: at(20, 1), present: at(1, 0.05), tones: at(1, 0.05), grown: at(20, 1), fresh: 1, lasting: 10 };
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

  it('counts one pluck for one note only', () => {
    const e = events();
    const s = new Session(parseChart('E4_ E4_ r r r'), 'beat', 180, e);
    const p = pluck(64);
    s.pluck(p, 0.08);
    s.pluck(p, 0.08);
    expect(e.hit).toHaveBeenCalledOnce();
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
});

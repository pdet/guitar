import { describe, expect, it, vi } from 'vitest';
import { MAX_MIDI, MIN_MIDI, type Pluck } from '../src/audio/detector';
import { parseChart, parseChords } from '../src/course/chart';
import { MODULE_1 } from '../src/course/module1';
import { Session } from '../src/game/session';

let id = 0;
const pluck = (midi: number, time = 0, final = true): Pluck => {
  const bins = MAX_MIDI - MIN_MIDI + 1;
  const at = (v: number, rest: number) => Array.from({ length: bins }, (_, i) => (i === midi - MIN_MIDI ? v : rest));
  return { type: 'pluck', id: ++id, time, stage: 2, final, pitch: midi, clarity: 0.98, level: -20, ownLevel: -120, gained: at(1, 0.05), rise: at(20, 1), present: at(1, 0.05), tones: at(1, 0.05), grown: at(20, 1), fresh: 1, lasting: 10 };
};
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

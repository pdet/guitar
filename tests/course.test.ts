import { describe, expect, it } from 'vitest';
import { parseChart, parseChords, type ChartNote } from '../src/course/chart';
import type { Step } from '../src/course/module1';
import { MODULES } from '../src/course/modules';
import { chordShape, type Press } from '../src/course/shapes';
import { MAX_MIDI, MIN_MIDI } from '../src/audio/detector';
import { FRETS } from '../src/ui/neck';

type PlayStep = Extract<Step, { kind: 'play' }>;
const steps = MODULES.flatMap((m) => m.lessons.flatMap((l) => l.steps.map((step) => ({ where: `${m.id}/${l.id}: ${step.title}`, step }))));
const plays = steps.filter((s): s is { where: string; step: PlayStep } => s.step.kind === 'play');
const chartOf = (s: PlayStep) => parseChart(s.chart, { meter: s.meter ?? 4, position: s.position ?? 1 });

/** Everything one hand has to do for this note. */
const presses = (n: ChartNote): Press[] => n.shape ?? [n];

describe('the course', () => {
  it('has eight modules of at most ten lessons, all named and with unique ids', () => {
    expect(MODULES).toHaveLength(8);
    const ids = MODULES.flatMap((m) => m.lessons.map((l) => l.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of MODULES) {
      expect(m.lessons.length).toBeGreaterThan(0);
      expect(m.lessons.length).toBeLessThanOrEqual(10);
      for (const l of m.lessons) expect(l.steps.some((s) => s.kind === 'play' || s.kind === 'tune' || s.kind === 'mic'), l.id).toBe(true);
    }
  });

  it.each(plays)('$where', ({ step }) => {
    const chart = chartOf(step);
    expect(chart.notes.length).toBeGreaterThan(3);
    if (step.chords) {
      const band = parseChords(step.chords, step.meter ?? 4);
      const end = band.at(-1)!;
      expect(end.beat + end.beats, 'the band stops with the player').toBe(chart.beats);
    }
    for (const box of step.boxes ?? []) expect(() => chordShape(box)).not.toThrow();

    chart.notes.forEach((n, i) => {
      const at = `note ${i + 1}, beat ${n.beat}`;
      for (const m of n.together ?? [n.midi]) {
        expect(m, at).toBeGreaterThanOrEqual(MIN_MIDI);
        expect(m, at).toBeLessThanOrEqual(MAX_MIDI);
      }
      const hand = presses(n);
      expect(new Set(hand.map((p) => p.string)).size, `${at}: one note per string`).toBe(hand.length);
      const pressed = hand.filter((p) => p.fret > 0 && n.technique !== 'harmonic');
      for (const p of pressed) expect(p.finger, `${at}: a pressed string needs a finger`).toBeGreaterThan(0);
      for (const a of pressed) {
        for (const b of pressed) {
          if (a.fret < b.fret) expect(a.finger, `${at}: fingers cross`).toBeLessThan(b.finger);
          expect(Math.abs(a.fret - b.fret), `${at}: too far to reach, and for the picture of the neck`).toBeLessThan(FRETS);
        }
      }
      const before = chart.notes[i - 1];
      if (n.technique && n.technique !== 'harmonic') {
        expect(before?.string, `${at}: ${n.technique} needs a ringing string`).toBe(n.string);
        if (n.technique === 'hammer') expect(n.fret).toBeGreaterThan(before!.fret);
        if (n.technique === 'pull') expect(n.fret).toBeLessThan(before!.fret);
        if (n.technique === 'slide') expect(n.fret).not.toBe(before!.fret);
        if (n.technique === 'slide') expect(n.finger, `${at}: a slide keeps its finger`).toBe(before!.finger);
      }
      // Faster than this, neither beginners nor the microphone can keep up.
      if (before && step.mode === 'beat') expect(((n.beat - before.beat) * 60) / step.bpm, at).toBeGreaterThan(0.2);
    });
  });
});

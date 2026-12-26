import { describe, expect, it } from 'vitest';
import { parseChart } from '../src/course/chart';
import { MODULES } from '../src/course/modules';
import { strumChart } from '../src/import/arrange';
import { stretchAt, stretches } from '../src/ui/hands';
import { pieceOf } from '../src/ui/lesson';
import { isStrummed } from '../src/ui/strumlane';

const names = (chart: string, meter = 4) => stretches(parseChart(chart, { meter }).notes).map((s) => `${s.chord}@${s.beat}`);

describe('the chord to hold', () => {
  it('lasts until a different one comes', () => {
    expect(names('[G] [G]^ [G] [G]^ | [G] [G] [D] [D] | [G]=')).toEqual(['G@0', 'D@6', 'G@8']);
  });

  it('stays while single strings are played between strums', () => {
    // The bass note already belongs to the new bar, and the walk back to the old one.
    expect(names('{G} s6 [G] s4 [G] | {D} s4 [D] 5/0 [D] | {G} s6 [G] {} 5/0 5/2(1) | {C} s5 [C] s4 [C]')).toEqual(['G@0', 'D@4', 'G@8', 'C@12']);
  });

  it('is another one when only the fingers differ', () => {
    const list = stretches(parseChart('[F]- [F:barre]-').notes);
    expect(list.map((s) => s.chord)).toEqual(['F', 'F']);
    expect(list.map((s) => s.shape.length)).toEqual([4, 6]);
  });

  it('is the first one during the count-in, and the next one after the last stroke, at most a beat ahead', () => {
    const shown = (bar: string, beats: number[]) => {
      const list = stretches(strumChart(bar, 4, ['G', 'D']).notes);
      return beats.map((beat) => list[stretchAt(list, beat)]!.chord).join(' ');
    };
    expect(shown('dudududududududu', [-4, 0, 3.75, 3.9, 4, 99])).toBe('G G G D D D');
    // The last chord of a bar may ring until a beat before the next one.
    expect(shown('d.d.d...', [2.2, 2.9, 3])).toBe('G G D');
    expect(shown('d.......', [0.2, 2.9, 3, 4])).toBe('G G D D');
  });

  it('is always the fingering that the exercise asks for', () => {
    const pieces = MODULES.flatMap((m) => m.lessons.flatMap((l) => l.steps.flatMap((s) => (s.kind === 'play' ? [pieceOf(s)] : [])))).filter((p) => isStrummed(p.chart.notes));
    expect(pieces.length).toBeGreaterThan(40);
    for (const { title, chart } of pieces) {
      const list = stretches(chart.notes);
      for (const n of chart.notes) {
        const held = list[stretchAt(list, n.beat)]!;
        if (n.chord) expect(held, `${title}, beat ${n.beat}`).toMatchObject({ chord: n.chord, shape: n.shape });
        else if (n.hold) expect(held.shape, `${title}, beat ${n.beat}`).toEqual(n.hold);
      }
    }
  });
});

describe('strums go to the lane', () => {
  const strummed = (chart: string) => isStrummed(parseChart(chart).notes);

  it('also with bass notes in between', () => {
    expect(strummed('[G] [G] [G] [G]')).toBe(true);
    expect(strummed('{G} s6 [G] s4 [G]')).toBe(true);
  });

  it('but tunes, picked chords and pinches stay on the neck', () => {
    expect(strummed('E4 E4 F4 G4')).toBe(false);
    expect(strummed('{G} s6 s4 s3 s2 | s1 s2 s3 [G]')).toBe(false);
    expect(strummed('{C} s5+s1 s3 s4+s2 s3')).toBe(false);
    expect(isStrummed([])).toBe(false);
  });
});

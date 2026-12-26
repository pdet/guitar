import { describe, expect, it } from 'vitest';
import { chordNote, parseChart, type ChartNote } from '../src/course/chart';
import { MODULE_1 } from '../src/course/module1';
import { MODULE_3 } from '../src/course/module3';
import { strumChart } from '../src/import/arrange';
import { countOf, isStrummed, reach, swingingHand } from '../src/ui/strumlane';

const song = 'D G Em A Bm E'.split(' ');
const popSong = strumChart('d.du.udu', 4, song).notes;

/** The same notes against beats that come up to 4% early or late. */
function uneven(notes: ChartNote[], beats: number) {
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pulses = Array.from({ length: beats + 1 }, (_, i) => ({ beat: i + (random() - 0.5) * 0.08, strong: i % 4 === 0 }));
  const place = (b: number) => {
    const i = Math.floor(b);
    return pulses[i]!.beat + (b - i) * (pulses[i + 1]!.beat - pulses[i]!.beat);
  };
  return { notes: notes.map((n) => ({ ...n, beat: place(n.beat) })), pulses: pulses.slice(0, beats) };
}

const step = (id: string, k: number) => {
  const s = MODULE_3.find((l) => l.id === id)!.steps[k]!;
  if (s.kind !== 'play') throw new Error('not a chart');
  return parseChart(s.chart, { meter: s.meter ?? 4 }).notes;
};

const pieces: Record<string, ChartNote[]> = {
  popSong,
  'uneven beats': uneven(popSong, 24).notes,
  sixteenths: strumChart('d...d.d...d.d.d.', 4, song).notes,
  'busy sixteenths': strumChart('d.dud.dud.dud.du', 4, song).notes,
  shuffle: Array.from({ length: 32 }, (_, i) => chordNote(i, Math.floor(i / 2) + (i % 2 ? 2 / 3 : 0), 0.4, 'E7', { up: i % 2 === 1 })),
  push: strumChart('d..u..d.', 4, song).notes,
  'one per bar': strumChart('d.......', 4, song).notes,
  waltz: strumChart('d.dudu', 3, song).notes,
  rising: step('rising-strum', 3),
  'bass and strum': step('two-bass', 1),
  'begins with an up': strumChart('.ud.ud.u', 4, song).notes,
};

/** Every time the hand crosses the middle, with its direction. */
function crossings(notes: ChartNote[], from: number, to: number, pulses?: { beat: number; strong: boolean }[], meter?: number) {
  const hand = swingingHand(notes, pulses, meter);
  const found: { beat: number; down: boolean }[] = [];
  const fine = 1 / 1024 + 1e-7;
  hand.moveTo(from);
  let last = hand.y;
  for (let b = from + fine; b < to; b += fine) {
    hand.moveTo(b);
    if (last < 0 !== hand.y < 0) found.push({ beat: b, down: hand.y > last });
    last = hand.y;
  }
  return found;
}

describe('the strumming hand', () => {
  for (const [name, notes] of Object.entries(pieces)) {
    it(`is in the middle of the strings on every stroke and moves the right way: ${name}`, () => {
      const hand = swingingHand(notes);
      for (const n of notes.filter((n) => n.shape)) {
        hand.moveTo(n.beat);
        expect(hand.y).toBeCloseTo(0, 6);
        expect(hand.touch).toBe(1);
        hand.moveTo(n.beat - 0.01);
        const before = hand.y;
        hand.moveTo(n.beat + 0.01);
        expect(Math.sign(before)).toBe(n.up ? 1 : -1);
        expect(Math.sign(hand.y)).toBe(n.up ? -1 : 1);
        expect(hand.tip).toBe(n.up ? -1 : 1);
      }
    });

    it(`never jumps and stays in its lane: ${name}`, () => {
      const hand = swingingHand(notes);
      const end = notes.at(-1)!.beat + 2;
      hand.moveTo(-4);
      let last = hand.y;
      for (let b = -4; b < end; b += 0.005) {
        hand.moveTo(b);
        expect(Math.abs(hand.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(hand.y - last)).toBeLessThan(0.09);
        last = hand.y;
      }
    });
  }

  it('meets a single bass string where it lies, on the way down', () => {
    const notes = pieces['bass and strum']!;
    const hand = swingingHand(notes);
    for (const n of notes.filter((n) => !n.shape)) {
      hand.moveTo(n.beat);
      const y = hand.y;
      expect(y * 3.25).toBeCloseTo(3.5 - n.string, 6);
      hand.moveTo(n.beat - 0.01);
      expect(hand.y).toBeLessThan(y);
      hand.moveTo(n.beat + 0.01);
      expect(hand.y).toBeGreaterThan(y);
    }
  });

  it('passes silently up between two downs, and keeps the pulse through the gaps', () => {
    // d.du.udu: every half beat, down on the numbers, up on the "and".
    const all = crossings(popSong, -2.1, 8.1);
    expect(all.length).toBe(21);
    all.forEach((c, i) => {
      expect(c.beat).toBeCloseTo(-2 + i / 2, 2);
      expect(c.down).toBe(i % 2 === 0);
    });
    const hand = swingingHand(popSong);
    hand.moveTo(0.5);
    expect(hand.touch).toBe(0);
    hand.moveTo(2);
    expect(hand.touch).toBe(0);
  });

  it('swings once per beat when there is one strum per bar, and limps in a shuffle', () => {
    expect(crossings(pieces['one per bar']!, 0.1, 3.9).map((c) => Math.round(c.beat * 100) / 100)).toEqual([0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    const limp = crossings(pieces.shuffle!, 0.1, 2.1).map((c) => c.beat);
    [2 / 3, 1, 5 / 3, 2].forEach((beat, i) => expect(limp[i]).toBeCloseTo(beat, 2));
  });

  it('swings in twos in a fast six, also with one strum per bar', () => {
    expect(crossings(pieces.rising!, 0.1, 6.1).map((c) => Math.round(c.beat))).toEqual([1, 2, 3, 4, 5, 6]);
    const slow = crossings(parseChart('[Am]= r- | [C]= r-', { meter: 6 }).notes, 0.1, 6.1, [], 6);
    expect(slow.map((c) => Math.round(c.beat))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(slow.map((c) => c.down)).toEqual([false, true, false, true, false, true]);
  });

  it('swings twice per beat in sixteenths, also through the gaps', () => {
    expect(crossings(pieces.sixteenths!, 0.1, 1.1).map((c) => Math.round(c.beat * 100) / 100)).toEqual([0.25, 0.5, 0.75, 1]);
  });

  it('swings on through a long gap that ends with an up', () => {
    const all = crossings(strumChart('d.d....u', 4, ['G', 'D']).notes, 0.1, 4.1);
    expect(all.map((c) => Math.round(c.beat * 100) / 100)).toEqual([0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]);
    expect(all.map((c) => c.down)).toEqual([false, true, false, true, false, true, false, true]);
  });

  it('goes on through a long intro and after the last stroke', () => {
    const late = popSong.map((n) => ({ ...n, beat: n.beat + 16 }));
    expect(crossings(late, -3.9, 16.1).length).toBe(40);
    const last = late.at(-1)!.beat;
    expect(crossings(late, last + 0.1, last + 4.1).length).toBe(8);
    const pulses = Array.from({ length: 80 }, (_, beat) => ({ beat, strong: beat % 4 === 0 }));
    expect(crossings(late, 75.9, 79.9, pulses).length).toBe(8);
  });

  it('comes down on every beat of a recording that gets faster and slower', () => {
    const pulses = [{ beat: 0, strong: true }];
    for (let i = 1; i < 48; i++) pulses.push({ beat: pulses.at(-1)!.beat + (i < 16 ? 1.25 : i < 32 ? 0.8 : 1), strong: i % 4 === 0 });
    const notes = pulses.filter((p) => p.strong).map((p, i) => chordNote(i, p.beat, 4, 'G'));
    const downs = crossings(notes, -4.1, pulses.at(-1)!.beat + 0.1, pulses).filter((c) => c.down);
    [-4, -3, -2, -1, ...pulses.map((p) => p.beat)].forEach((beat, i) => expect(downs[i]!.beat).toBeCloseTo(beat, 2));
  });
});

describe('what a stroke catches', () => {
  it('goes from the thickest string of the shape to the thinnest', () => {
    expect(reach(chordNote(0, 0, 1, 'G'))).toEqual([6, 5, 4, 3, 2, 1]);
    expect(reach(chordNote(0, 0, 1, 'A'))).toEqual([5, 4, 3, 2, 1]);
    expect(reach(chordNote(0, 0, 1, 'D'))).toEqual([4, 3, 2, 1]);
  });
  it('catches only thin strings on the way up', () => {
    expect(reach(chordNote(0, 0, 1, 'G', { up: true }))).toEqual([4, 3, 2, 1]);
    expect(reach(chordNote(0, 0, 1, 'D', { up: true }))).toEqual([4, 3, 2, 1]);
    // A power chord has none, so it is struck as it is.
    expect(reach(chordNote(0, 0, 1, 'E5', { up: true })).length).toBeGreaterThan(1);
  });
});

describe('the count', () => {
  const bar = (notes: ChartNote[], end: number, meter: number, pulses?: { beat: number; strong: boolean }[]) =>
    countOf(notes, end, meter, pulses).map((t) => t.text).join(' ');
  it('uses the subdivision of the strokes', () => {
    expect(bar(strumChart('dddd', 4, ['G']).notes, 4, 4)).toBe('1 2 3 4');
    expect(bar(strumChart('d.du.udu', 4, ['G']).notes, 4, 4)).toBe('1 & 2 & 3 & 4 &');
    expect(bar(strumChart('d.dud.dud.dud.du', 4, ['G']).notes, 4, 4)).toBe('1 e & a 2 e & a 3 e & a 4 e & a');
    expect(bar(pieces.shuffle!.slice(0, 8), 4, 4)).toBe('1 & a 2 & a 3 & a 4 & a');
    expect(bar(strumChart('d.dudu', 3, ['G', 'C']).notes, 6, 3)).toBe('1 & 2 & 3 & 1 & 2 & 3 &');
    expect(bar(pieces.rising!.slice(0, 5), 6, 6)).toBe('1 2 3 4 5 6');
  });
  it('gives the last beat its full length', () => {
    const notes = [chordNote(0, 0, 1, 'G'), chordNote(1, 1, 0.5, 'G'), chordNote(2, 1.5, 0.25, 'G', { up: true })];
    expect(countOf(notes, 1.75, 4).map((t) => t.beat)).toEqual([0, 0.5, 1, 1.5]);
  });
  it('follows the pulses of a recording', () => {
    const { notes, pulses } = uneven(popSong, 24);
    const ticks = countOf(notes, 24, 4, pulses);
    expect(ticks.filter((t) => t.kind !== 'part').map((t) => t.beat)).toEqual(pulses.map((p) => p.beat));
    expect(ticks.filter((t) => t.kind === 'bar').length).toBe(6);
    for (const n of notes) expect(Math.min(...ticks.filter((t) => t.played).map((t) => Math.abs(t.beat - n.beat)))).toBeLessThan(0.03);
  });
});

describe('isStrummed', () => {
  const strum = (id: number) => chordNote(id, id, 1, 'G');
  const single = (id: number): ChartNote => ({ id, beat: id, beats: 1, midi: 40, string: 6, fret: 0, finger: 0 });
  const pinch = (id: number): ChartNote => ({ ...strum(id), together: [40, 64] });
  it('needs more than a third of the notes to be strums', () => {
    expect(isStrummed([strum(0), single(1), single(2)])).toBe(false);
    expect(isStrummed([strum(0), strum(1), single(2), single(3), single(4)])).toBe(true);
    expect(isStrummed([strum(0)])).toBe(true);
    expect(isStrummed([])).toBe(false);
  });
  it('does not take strings plucked together for a strum', () => {
    expect(isStrummed([pinch(0), pinch(1), pinch(2)])).toBe(false);
  });
  it('sorts the course as expected', () => {
    expect(isStrummed(step('two-bass', 1))).toBe(true);
    expect(isStrummed(step('two-bass', 2))).toBe(true);
    const tune = MODULE_1.find((l) => l.id === 'song')!.steps.find((s) => s.kind === 'play')!;
    expect(isStrummed(parseChart((tune as { chart: string }).chart).notes)).toBe(false);
  });
});

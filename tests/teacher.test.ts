import { describe, expect, it } from 'vitest';
import { renderBand } from '../src/audio/sounds';
import { parseChart, parseChords } from '../src/course/chart';
import type { Step } from '../src/course/module1';
import { MODULES } from '../src/course/modules';
import { chordShape } from '../src/course/shapes';
import type { SessionNote } from '../src/game/session';
import { slower } from '../src/ui/lesson';
import { describe as instruct } from '../src/ui/play';
import { reach } from '../src/ui/strumlane';

const steps = MODULES.flatMap((m) => m.lessons.flatMap((l) => l.steps));
const plays = steps.filter((s): s is Extract<Step, { kind: 'play' }> => s.kind === 'play');
const words = steps.flatMap((s) => [s.title, ...s.text]).join('\n');

/** Strings and frets under a finger, thickest first: "5/2". */
const at = (chord: string, finger: 1 | 2 | 3 | 4) => chordShape(chord).filter((p) => p.finger === finger).map((p) => `${p.string}/${p.fret}`).join(' ');
const from = (chord: string) => chordShape(chord)[0]!.string;
const open = (chord: string) => chordShape(chord).filter((p) => !p.fret).map((p) => p.string);
const fingers = (chord: string) => ([1, 2, 3, 4] as const).map((f) => at(chord, f));
/** The barre and the fret it lies on. */
const barre = (chord: string) => at(chord, 1).split(' ');

// Every sentence about fingers, strings and frets, next to what the chord picture says.
const CLAIMS: [sentence: string, picture: unknown, says: unknown][] = [
  ['Em needs only your middle and ring finger, side by side at fret 2', fingers('Em'), ['', '5/2', '4/2', '']],
  ['For Am it sits on the thinner strings, for E it moves over by one', [fingers('Am'), fingers('E')], [['2/1', '4/2', '3/2', ''], ['3/1', '5/2', '4/2', '']]],
  ['try to start your strum on string 5', from('Am'), 5],
  ['From Em to E only the index finger is added', fingers('E'), ['3/1', ...fingers('Em').slice(1)]],
  ['From Am to Em the index finger lifts and the other two move over by one string', [fingers('Am'), fingers('Em')], [['2/1', '4/2', '3/2', ''], ['', '5/2', '4/2', '']]],
  ['Em becomes E when the index finger lands on string 3', at('E', 1), '3/1'],
  ['Ring finger on string 5, middle finger on string 4, index finger on string 2', fingers('C'), ['2/1', '4/2', '5/3', '']],
  ['Coming from Am, only the ring finger moves: from string 3 over to string 5', [at('Am', 3), fingers('Am').slice(0, 2)], ['3/2', fingers('C').slice(0, 2)]],
  ['Strings 3 and 1 ring open between your fingers', open('C'), [3, 1]],
  ['Am and C start at string 5. Only E, near the end, takes all six', ['Am', 'C', 'E'].map(from), [5, 5, 6]],
  ['The middle finger takes string 6, the index finger string 5, and the ring finger reaches across to string 1', fingers('G'), ['5/2', '6/3', '1/3', '']],
  ['The three strings in the middle ring open', open('G'), [4, 3, 2]],
  ['The index finger stays where it is, on string 5, and the middle finger moves from string 6 to string 4', [fingers('G').slice(0, 2), fingers('Em:index')], [['5/2', '6/3'], ['5/2', '4/2', '', '']]],
  ['it jumps from string 1 to string 5. Middle and index finger follow to strings 4 and 2', [at('G', 3), fingers('C')], ['1/3', ['2/1', '4/2', '5/3', '']]],
  ['Index finger on string 3, middle finger on string 1, both at fret 2. The ring finger sits between them on string 2, one fret higher', fingers('D'), ['3/2', '1/2', '2/3', '']],
  ['at string 6 for G, at string 5 for C, at string 4 for D', ['G', 'C', 'D'].map(from), [6, 5, 4]],
  ['three fingers squeeze into fret 2', fingers('A'), ['4/2', '3/2', '2/2', '']],
  ['the index finger presses fret 1 of string 1, and the middle finger takes string 3', [fingers('D'), fingers('Dm')], [['3/2', '1/2', '2/3', ''], ['1/1', '3/2', '2/3', '']]],
  ['the index finger goes to fret 1 of string 1', at('G7', 1), '1/1'],
  ['string 6 for G and Em, string 5 for C and Am, and string 4 for D', ['G', 'Em', 'C', 'Am', 'D'].map(from), [6, 6, 5, 5, 4]],
  ['E7 lifts the ring finger from E, and A7 leaves string 3 open', [fingers('E7'), open('A7').includes(3), open('A').includes(3)], [[at('E', 1), at('E', 2), '', ''], true, false]],
  ['B7 needs four fingers', fingers('B7').every(Boolean), true],
  ['The middle finger on string 5 leads. It stays put when you go to E7', [at('B7', 2), at('E7', 2)], ['5/2', '5/2']],
  ['the small version on four strings. The index finger lies flat across strings 1 and 2', [from('F'), at('F', 1)], [4, '2/1 1/1']],
  ['three strings each. For D5 the ring finger sits one fret higher', ['E5', 'A5', 'D5'].map(fingers), [['5/2', '', '4/2', ''], ['4/2', '', '3/2', ''], ['3/2', '', '2/3', '']]],
  ['string 6 at fret 3, which is G, and you have G5. At fret 5 it is A5, at fret 1 it is F5', ['G5', 'A5:5', 'F5'].map((c) => at(c, 1)), ['6/3', '6/5', '6/1']],
  ['works from string 5: fret 3 is C5', at('C5', 1), '5/3'],
  ['The same shape at frets 5, 3 and 2: Am, Gm and F♯m', ['Am:5', 'Gm:3', 'F#m'].map((c) => barre(c)[0]), ['6/5', '6/3', '6/2']],
  ['At fret 1 it is F, at fret 3 it is G', ['F:barre', 'G:3'].map((c) => barre(c)[0]), ['6/1', '6/3']],
  ['String 3 is the only one under the middle finger. The barre takes strings 6, 2 and 1', [at('F:barre', 2), at('F:barre', 1)], ['3/2', '6/1 2/1 1/1']],
  ['From C, let the ring finger lead. It stays on string 5', [at('C', 3), at('F:barre', 3)], ['5/3', '5/3']],
  ['Slide the shape of Am up by two frets, put the barre behind it, and it becomes Bm. At fret 4 it is C♯m', ['Bm', 'C#m'].map((c) => barre(c)[0]), ['5/2', '5/4']],
  ['Ring finger and pinky move over by one string, and the middle finger lifts for F♯m', [fingers('Bm').slice(1), fingers('F#m').slice(1)], [['2/3', '4/4', '3/4'], ['', '5/4', '4/4']]],
  ['Fret 2 is B, fret 3 is C, fret 5 is D', ['B', 'C:3', 'D:5'].map((c) => barre(c)[0]), ['5/2', '5/3', '5/5']],
  ['G at fret 3 and C at fret 3', ['G:3', 'C:3'].map((c) => barre(c)[0]), ['6/3', '5/3']],
  ['Cmaj7 is C without the index finger. Am7 is Am without the ring finger', [fingers('Cmaj7'), at('Am7', 3), fingers('Am7').slice(0, 2)], [['', ...fingers('C').slice(1)], '', fingers('Am').slice(0, 2)]],
  ['Dsus4 is D with the pinky added', [at('Dsus4', 4), at('Dsus4', 1), at('Dsus4', 3)], ['1/3', at('D', 1), at('D', 3)]],
  ['A7 from string 6 at fret 5. D7 and E7 from string 5, at frets 5 and 7', ['A7:5', 'D7:5', 'E7:7'].map((c) => barre(c)[0]), ['6/5', '5/5', '5/7']],
];

describe('what a teacher checks', () => {
  it.each(CLAIMS)('%s', (sentence, picture, says) => {
    expect(words).toContain(sentence);
    expect(picture).toEqual(says);
  });

  it('strums up only between the beats, and on every second one of six quick beats', () => {
    for (const s of plays) {
      for (const n of parseChart(s.chart, { meter: s.meter ?? 4, position: s.position ?? 1 }).notes) {
        if (n.up) expect(s.meter === 6 ? n.beat % 2 : n.beat % 1, `${s.title}, beat ${n.beat}`).toBeGreaterThan(0.4);
      }
    }
  });

  it('holds Em with index and middle finger wherever it comes after G', () => {
    for (const s of plays) {
      const strums = parseChart(s.chart, { meter: s.meter ?? 4, position: s.position ?? 1 }).notes.filter((n) => n.chord);
      strums.forEach((n, i) => {
        if (n.chord === 'Em' && strums[i - 1]?.chord === 'G') expect(n.shape, `${s.title}, beat ${n.beat}`).toEqual(chordShape('Em:index'));
      });
    }
  });

  it('has the speed chosen that the text tells to start with', () => {
    const told = plays.flatMap((s) => [...s.text.join(' ').matchAll(/Start at (\d+) percent/g)].map((m) => [s.title, Number(m[1]) / 100, s.speeds?.[1]] as const));
    expect(told.length).toBeGreaterThan(2);
    for (const [title, says, chosen] of told) expect(chosen, title).toBe(says);
  });

  it('goes down the speeds on offer, one at a time', () => {
    const ladder = [0.55, 0.7, 0.85, 1];
    expect([1, 0.85, 0.7].map((v) => slower(v, ladder))).toEqual([0.85, 0.7, 0.55]);
    // Below the last one, and in songs of your own, there are no steps.
    expect([slower(0.6, [0.6, 0.8, 1]), slower(1), slower(0.6)]).toEqual([0.5, 0.8, 0.5]);
  });

  it('never says left or right hand, because some players are left-handed', () => {
    expect(words).not.toMatch(/\b(left|right) hand\b|on the (left|right)\b/i);
  });

  it('tells which strings to strum the way the lessons do', () => {
    const say = (chart: string) => instruct(parseChart(chart).notes[0] as SessionNote);
    expect(['[G]=', '[C]=', '[D]=', '[E5]=', '[A5]=', '[D5]=', '[C5]=', '[G]^='].map(say)).toEqual([
      'Strum all strings', 'Strum from string 5', 'Strum from string 4', 'Strum only strings 6 to 4', 'Strum only strings 5 to 3', 'Strum only strings 4 to 2', 'Strum only strings 5 to 3', 'Strum up',
    ]);
  });

  it('leaves the thick strings to the bass notes', () => {
    const [bass, brush] = parseChart('{G} s6 [G] s4 [G]').notes as [SessionNote, SessionNote];
    expect([bass, brush].map(instruct)).toEqual(['String 6, fret 3, middle finger', 'Brush the thin strings lightly']);
    expect(reach(brush)).toEqual([4, 3, 2, 1]);
    // The hand still holds the whole chord.
    expect(brush.shape).toEqual(chordShape('G'));
  });

  it('lets the shaker limp in a shuffle', () => {
    const rate = 24000;
    const band = (shuffle: boolean) => renderBand(parseChords('E7 E7'), 1, rate, 4, shuffle);
    // Bass and pad are smooth, the shaker is not.
    const hiss = (x: Float32Array, beat: number) => x.subarray(beat * rate, (beat + 0.02) * rate).reduce((sum, v, i, part) => sum + Math.abs(v - 2 * (part[i - 1] ?? v) + (part[i - 2] ?? v)), 0);
    for (const [shuffle, there, gone] of [[false, 2.5, 2 + 2 / 3], [true, 2 + 2 / 3, 2.5]] as const) {
      expect(hiss(band(shuffle), there)).toBeGreaterThan(20 * hiss(band(shuffle), gone));
    }
  });
});

import { chordTones } from '../audio/strum';
import { OPEN_MIDI, STRING_NUMBERS, type StringNo } from '../music';
import { chordShape, type Press } from './shapes';

/** Ways to sound a note without plucking it, and the bell tone of a string touched lightly. */
export type Technique = 'hammer' | 'pull' | 'slide' | 'harmonic';

export interface ChartNote {
  id: number;
  /** Position and length in beats (quarter notes). */
  beat: number;
  beats: number;
  midi: number;
  string: StringNo;
  fret: number;
  /** 0 = open string, 1 = index ... 4 = pinky. */
  finger: number;
  /** Several strings at once: every fingertip including the one above. */
  shape?: Press[];
  /** Chord name to show, and the note names (0 = C) that must sound. */
  chord?: string;
  tones?: number[];
  /** Strum from the thin strings upward. */
  up?: boolean;
  /** A strum between bass notes: only over the thin strings, so that the bass rings on. */
  light?: boolean;
  /** Two or three strings plucked together: every pitch that must sound. */
  together?: number[];
  technique?: Technique;
  /** Chord the hand keeps holding while single strings are picked. */
  hold?: Press[];
  /** Name to show where the held chord begins. */
  label?: string;
}

export interface Chart {
  notes: ChartNote[];
  beats: number;
}

export interface ChartOptions {
  /** Beats per bar. */
  meter?: number;
  /** Fret under the index finger, to work out which finger plays which fret. */
  position?: number;
}

const LENGTHS: Record<string, number> = { '': 1, ',': 0.25, t: 1 / 3, _: 0.5, T: 2 / 3, '_.': 0.75, '.': 1.5, '-': 2, '-.': 3, '=': 4 };
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const PREFIX: Record<string, Technique> = { h: 'hammer', p: 'pull', '~': 'slide', '*': 'harmonic' };
/** How far above the open string a natural harmonic sounds. */
const HARMONIC: Record<number, number> = { 12: 12, 7: 19, 5: 24 };
const THIN_FIRST = [...STRING_NUMBERS].reverse();
const FULL = 1e-6;

/** Where a note lies in first position. */
function locate(name: string): [StringNo, number] {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name)!;
  const midi = 12 * (Number(m[3]) + 1) + LETTERS[m[1]!]! + (m[2] === '#' ? 1 : m[2] ? -1 : 0);
  const string = THIN_FIRST.find((s) => OPEN_MIDI[s] <= midi);
  const fret = string ? midi - OPEN_MIDI[string] : 99;
  if (!string || fret > 4) throw new Error(`Chart: no fingering for ${name}`);
  return [string, fret];
}

/**
 * Charts are written as tokens with a length suffix, bars split by `|`:
 *
 *   C4 F#3      a note, played in first position
 *   3/5 3/5(1)  string 3, fret 5, with the finger in brackets if it is not the obvious one
 *   h3/7 p3/5   hammer-on, pull-off      ~3/7 slide      *3/12 natural harmonic
 *   5/3+2/1     strings plucked together
 *   [G] [G]^    a chord strummed down, up
 *   {G}         keep holding this chord; then s5 is string 5 as fretted in it, s5+s1 a pinch
 *   r           rest
 *
 * Lengths in beats: `=` 4, `-.` 3, `-` 2, `.` 1.5, none 1, `_.` 0.75, `T` 2/3, `_` 0.5, `t` 1/3, `,` 0.25
 */
export function parseChart(source: string, { meter = 4, position = 1 }: ChartOptions = {}): Chart {
  const notes: ChartNote[] = [];
  let beat = 0;
  let hold: { name: string; shape: Press[]; fresh: boolean } | null = null;

  const press = (token: string): Press & { technique?: Technique } => {
    const held = /^s([1-6])$/.exec(token);
    if (held) {
      const p = hold?.shape.find((q) => q.string === Number(held[1]));
      if (!p) throw new Error(`Chart: string ${held[1]} is not part of ${hold?.name ?? 'any chord'}`);
      return p;
    }
    const m = /^([hp~*]?)(?:([1-6])\/(\d+)|([A-G][#b]?\d))(?:\((\d)\))?$/.exec(token);
    if (!m) throw new Error(`Chart: cannot read "${token}"`);
    const [string, fret] = m[4] ? locate(m[4]) : [Number(m[2]) as StringNo, Number(m[3])];
    const technique = PREFIX[m[1]!];
    const finger = m[5] ? Number(m[5]) : fret === 0 || technique === 'harmonic' ? 0 : fret - position + 1;
    if (finger < 0 || finger > 4) throw new Error(`Chart: "${token}" is out of reach in position ${position}`);
    return { string, fret, finger, ...(technique ? { technique } : {}) };
  };

  source.split('|').forEach((bar, barIndex) => {
    const start = beat;
    for (const token of bar.trim().split(/\s+/).filter(Boolean)) {
      const chordChange = /^\{([^}]*)\}$/.exec(token);
      if (chordChange) {
        hold = chordChange[1] ? { name: chordChange[1], shape: chordShape(chordChange[1]), fresh: true } : null;
        continue;
      }
      const match = /^(.*?[\d\])r^])(_\.|-\.|[,t_T.=-]?)$/.exec(token);
      if (!match) throw new Error(`Chart: cannot read "${token}" in bar ${barIndex + 1}`);
      const [, what, suffix] = match as unknown as [string, string, string];
      const beats = LENGTHS[suffix]!;
      const id = notes.length;
      const strum = /^\[(.+)\](\^?)$/.exec(what);
      if (strum) notes.push({ ...chordNote(id, beat, beats, strum[1]!, { up: strum[2] === '^' }), ...(hold ? { light: true } : {}) });
      else if (what !== 'r') {
        const parts = what.split('+').map(press).sort((a, b) => b.string - a.string);
        const { technique, ...first } = parts[0]!;
        const pitch = (p: Press) => OPEN_MIDI[p.string] + (technique === 'harmonic' ? HARMONIC[p.fret]! : p.fret);
        const note: ChartNote = { id, beat, beats, ...first, midi: pitch(first) };
        if (technique) note.technique = technique;
        if (parts.length > 1) {
          note.shape = parts.map(({ string, fret, finger }) => ({ string, fret, finger }));
          note.together = note.shape.map(pitch);
        }
        if (hold) {
          note.hold = hold.shape;
          if (hold.fresh) note.label = hold.name.split(':')[0]!;
          hold.fresh = false;
        }
        notes.push(note);
      }
      beat += beats;
    }
    if (Math.abs(beat - start - meter) > FULL) throw new Error(`Chart: bar ${barIndex + 1} has ${beat - start} beats, expected ${meter}`);
    beat = start + meter; // no rounding errors from triplets
  });
  return { notes, beats: beat };
}

/** A strummed chord. With a capo every shape sounds `capo` semitones higher than its name. */
export function chordNote(id: number, beat: number, beats: number, name: string, { up = false, capo = 0 } = {}): ChartNote {
  const shape = chordShape(name);
  const bass = shape[0]!;
  const chord = name.split(':')[0]!;
  return { id, beat, beats, ...bass, midi: OPEN_MIDI[bass.string] + bass.fret + capo, shape, chord, tones: chordTones(chord).map((t) => (t + capo) % 12), up };
}

export interface ChordSpan {
  chord: string;
  beat: number;
  beats: number;
}

/** "C G C C:2 G:2" - one chord per bar unless a length in beats is given. */
export function parseChords(source: string, meter = 4): ChordSpan[] {
  let beat = 0;
  return source
    .split(/[\s|]+/)
    .filter(Boolean)
    .map((token) => {
      const [chord, length] = token.split(':');
      const span = { chord: chord!, beat, beats: length ? Number(length) : meter };
      beat += span.beats;
      return span;
    });
}

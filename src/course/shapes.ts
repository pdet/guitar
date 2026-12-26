import { OPEN_MIDI, type StringNo } from '../music';

/** One fingertip (or open string) of a chord or a pinch. */
export interface Press {
  string: StringNo;
  fret: number;
  /** 0 = open, 1 = index ... 4 = pinky. Fingers used twice at one fret lie flat: a barre. */
  finger: number;
}

/** Written the way guitarists do, from the thickest string to the thinnest: frets, then fingers. */
const OPEN_SHAPES: Record<string, [frets: string, fingers: string]> = {
  C: ['x32010', 'x32010'],
  D: ['xx0232', 'xx0132'],
  E: ['022100', '023100'],
  F: ['xx3211', 'xx3211'],
  G: ['320003', '210003'],
  A: ['x02220', 'x01230'],
  Am: ['x02210', 'x02310'],
  Dm: ['xx0231', 'xx0231'],
  Em: ['022000', '023000'],
  /** From G, where the index finger already lies on string 5. */
  'Em:index': ['022000', '012000'],
  A7: ['x02020', 'x02030'],
  B7: ['x21202', 'x21304'],
  C7: ['x32310', 'x32410'],
  D7: ['xx0212', 'xx0213'],
  E7: ['020100', '020100'],
  G7: ['320001', '320001'],
  Am7: ['x02010', 'x02010'],
  Dm7: ['xx0211', 'xx0211'],
  Em7: ['022030', '012030'],
  Cmaj7: ['x32000', 'x32000'],
  Fmaj7: ['xx3210', 'xx3210'],
  Gmaj7: ['320002', '310002'],
  Dsus4: ['xx0233', 'xx0134'],
  Dsus2: ['xx0230', 'xx0130'],
  Asus2: ['x02200', 'x01200'],
  Asus4: ['x02230', 'x01230'],
  Esus4: ['022200', '023400'],
  Cadd9: ['x32030', 'x21030'],
  E5: ['022xxx', '013xxx'],
  A5: ['x022xx', 'x013xx'],
  D5: ['xx023x', 'xx013x'],
};

/** Movable shapes, written as if the root were on the open string; the index finger lies flat. */
const MOVABLE: Record<string, { root: 6 | 5; frets: string; fingers: string }[]> = {
  '': [
    { root: 6, frets: '022100', fingers: '134211' },
    { root: 5, frets: 'x02220', fingers: 'x12341' },
  ],
  m: [
    { root: 6, frets: '022000', fingers: '134111' },
    { root: 5, frets: 'x02210', fingers: 'x13421' },
  ],
  '7': [
    { root: 6, frets: '020100', fingers: '131211' },
    { root: 5, frets: 'x02020', fingers: 'x13141' },
  ],
  m7: [
    { root: 6, frets: '020000', fingers: '131111' },
    { root: 5, frets: 'x02010', fingers: 'x13121' },
  ],
  '5': [
    { root: 6, frets: '022xxx', fingers: '134xxx' },
    { root: 5, frets: 'x022xx', fingers: 'x134xx' },
  ],
};

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function read(frets: string, fingers: string, up = 0): Press[] {
  return [...frets].flatMap((f, i) => (f === 'x' ? [] : [{ string: (6 - i) as StringNo, fret: Number(f) + up, finger: Number(fingers[i]) || 0 }]));
}

/**
 * Fingering for a chord name. "F" is the small, beginner-friendly F; "F:barre" the full one.
 * "A:5" asks for the shape nearest to fret 5, "Em:index" for other fingers.
 */
export function chordShape(name: string): Press[] {
  const [chord, wish] = name.split(':') as [string, string?];
  if (OPEN_SHAPES[name]) return read(...OPEN_SHAPES[name]);
  const m = /^([A-G])([#b]?)(.*)$/.exec(chord);
  const shapes = m && MOVABLE[m[3]!];
  if (!shapes) throw new Error(`No shape for ${name}`);
  const root = LETTERS[m![1]!]! + (m![2] === '#' ? 1 : m![2] ? 11 : 0);
  const near = wish && wish !== 'barre' ? Number(wish) : 1;
  const options = shapes.flatMap((s) => {
    const fret = (((root - OPEN_MIDI[s.root]) % 12) + 12) % 12;
    return [fret, fret + 12].filter((f) => f > 0).map((f) => ({ s, f }));
  });
  const best = options.reduce((a, b) => (Math.abs(b.f - near) < Math.abs(a.f - near) ? b : a));
  return read(best.s.frets, best.s.fingers, best.f);
}

/** How hard a chord is for someone in their first months: 0 is easy, 1 is a full barre chord. */
export function chordEffort(name: string): number {
  const easy: Record<string, number> = { Em: 0, G: 0.1, C: 0.1, D: 0.1, Am: 0.05, E: 0.05, A: 0.1, Dm: 0.15, Em7: 0, Am7: 0, D7: 0.1, E7: 0.05, A7: 0.05, G7: 0.15, C7: 0.3, B7: 0.35, F: 0.5 };
  return easy[name] ?? (OPEN_SHAPES[name] ? 0.3 : 1);
}

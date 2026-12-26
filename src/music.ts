/** Strings are numbered the way guitarists do: 1 = thinnest (high E), 6 = thickest (low E). */
export type StringNo = 1 | 2 | 3 | 4 | 5 | 6;

export const STRING_NUMBERS: readonly StringNo[] = [6, 5, 4, 3, 2, 1];

export const OPEN_MIDI: Record<StringNo, number> = { 6: 40, 5: 45, 4: 50, 3: 55, 2: 59, 1: 64 };

export const STRING_NAME: Record<StringNo, string> = { 6: 'E', 5: 'A', 4: 'D', 3: 'G', 2: 'B', 1: 'E' };

/** One colour per string, used on the highway, the neck diagram and the tuner alike. */
export const STRING_COLOR: Record<StringNo, string> = {
  6: '#ff8f3f',
  5: '#c79bff',
  4: '#74dd84',
  3: '#ff6b62',
  2: '#ffd24d',
  1: '#5cc9ff',
};

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export const midiToFreq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
export const freqToMidi = (freq: number) => 69 + 12 * Math.log2(freq / 440);
export const noteName = (midi: number) => NAMES[((midi % 12) + 12) % 12]!;

export const FINGER_NAME = ['open', 'index', 'middle', 'ring', 'pinky'] as const;

export const ordinalString: Record<StringNo, string> = {
  1: '1st (thinnest)',
  2: '2nd',
  3: '3rd',
  4: '4th',
  5: '5th',
  6: '6th (thickest)',
};

const ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** The same chord some semitones higher. */
export function shiftChord(chord: string, by: number): string {
  const m = /^([A-G]#?)(.*)$/.exec(chord);
  return m ? ROOTS[(ROOTS.indexOf(m[1]!) + by + 120) % 12]! + m[2] : chord;
}

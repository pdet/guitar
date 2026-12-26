import type { Chart } from './chart';
import type { StringNo } from '../music';
import type { Piece } from '../ui/play';

/** What the 3D guitar shows next to an instruction card. */
export interface GuitarView {
  focus: 'whole' | 'strings' | 'headstock' | 'frets';
  labels?: ('headstock' | 'pegs' | 'nut' | 'neck' | 'frets' | 'soundhole' | 'bridge')[];
  /** Fingertips to show pressed on the neck. */
  fingers?: { string: StringNo; fret: number; finger: number }[];
  /** The fret that the label for frets points at. */
  fret?: number;
  /** Strings to light up. */
  strings?: StringNo[];
}

interface StepBase {
  title: string;
  text: string[];
}

export type Step =
  | (StepBase & { kind: 'info'; guitar: GuitarView; /** Chord pictures. */ boxes?: string[] })
  | (StepBase & { kind: 'mic' })
  | (StepBase & { kind: 'tune' })
  | (StepBase & { kind: 'sync' })
  | (StepBase & {
      kind: 'play';
      /** wait: notes stop at the line until played. beat: keep time with the click. */
      mode: 'wait' | 'beat';
      chart: string;
      bpm: number;
      chords?: string;
      /** Offer a choice of speeds, as fractions of `bpm`. */
      speeds?: number[];
      /** Beats per bar, 4 unless given. */
      meter?: number;
      /** Fret under the index finger. */
      position?: number;
      /** Fret of the capo: everything sounds that much higher. */
      capo?: number;
      /** Chord pictures on the card. */
      boxes?: string[];
      /** For music that is not written down here, such as the player's own songs. */
      make?: (speed: number) => Promise<Piece>;
      /** Builds the notes in place of `chart`. */
      notes?: () => Chart;
    });

export interface Lesson {
  id: string;
  name: string;
  summary: string;
  steps: Step[];
}

const LINE_1 = 'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4. D4_ D4-';
const LINE_2 = 'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4. C4_ C4-';
const BRIDGE = 'D4 D4 E4 C4 | D4 E4_ F4_ E4 C4 | D4 E4_ F4_ E4 D4 | C4 D4 G3-';

const CHORDS_1 = 'C G C C:2 G:2';
const CHORDS_2 = 'C G C G:2 C:2';
const CHORDS_BRIDGE = 'G:2 C:2 G:2 C:2 G:2 E7:2 Am:1 D7:1 G:2';

export const SONG = {
  title: 'Ode to Joy',
  chart: [LINE_1, LINE_2, BRIDGE, LINE_2].join(' | '),
  chords: [CHORDS_1, CHORDS_2, CHORDS_BRIDGE, CHORDS_2].join(' '),
  bpm: 80,
};

export const MODULE_1: Lesson[] = [
  {
    id: 'meet',
    name: 'Meet your guitar',
    summary: 'How to hold it, what the parts are called, and a microphone check.',
    steps: [
      {
        kind: 'info',
        title: 'Get comfortable',
        text: [
          'Sit up and rest the curve of the body on your leg. Tilt the neck slightly upward.',
          'One hand presses strings on the neck. That is your fretting hand. The other plucks them over the sound hole. That is your picking hand.',
          'You can pluck with a pick or with your thumb. Both work here.',
        ],
        guitar: { focus: 'whole', labels: ['headstock', 'nut', 'frets', 'neck', 'soundhole', 'bridge'] },
      },
      {
        kind: 'info',
        title: 'Six strings, thin to thick',
        text: [
          'Strings are numbered from the thinnest. String 1 is the thin, high one. String 6 is the thick, low one.',
          'From thick to thin they are named E, A, D, G, B, E. Try: “Every Acoustic Deserves Good, Bright Evenings.”',
          'Each string has its own color, on the neck and in the chord pictures.',
        ],
        guitar: { focus: 'strings', strings: [1, 2, 3, 4, 5, 6] },
      },
      {
        kind: 'mic',
        title: 'Let me hear you',
        text: [
          'I listen through your microphone. The sound stays on this computer: nothing is recorded or sent anywhere.',
          'Sit within an arm’s length of it. Headphones are best. Speakers work too: I listen to myself for a moment first, then filter my own sound out.',
        ],
      },
    ],
  },
  {
    id: 'tune',
    name: 'Get in tune',
    summary: 'Bring all six strings to the right pitch.',
    steps: [
      {
        kind: 'info',
        title: 'Every string has a peg',
        text: [
          'Follow a string up to the headstock to find its tuning peg. Tightening raises the note. Loosening lowers it.',
          'Pluck, turn a little, pluck again. Small turns are enough.',
          'If the note is already far too high, loosen first. A string wound much too tight can snap.',
        ],
        guitar: { focus: 'headstock', labels: ['pegs', 'nut'] },
      },
      {
        kind: 'tune',
        title: 'Tune up',
        text: ['Start with string 6, the thickest. Let it ring while you turn the peg, and hold the marker in the middle.'],
      },
    ],
  },
  {
    id: 'open',
    name: 'Three open strings',
    summary: 'Play your first notes: G, B and E.',
    steps: [
      {
        kind: 'info',
        title: 'Play without pressing',
        text: [
          'An open string is one you pluck without pressing anything. It is written as 0.',
          'You will use the three thinnest strings: string 3 is G, string 2 is B, string 1 is E.',
          'Pluck downward, just that one string, and let it ring.',
        ],
        guitar: { focus: 'strings', strings: [1, 2, 3] },
      },
      {
        kind: 'play',
        mode: 'wait',
        title: 'Take your time',
        text: ['Notes roll toward you and wait at the line. Pluck the matching string. There is no rush.'],
        chart: 'G3 G3 B3 B3 | E4 E4 B3 B3 | G3 B3 E4 B3 | G3 E4 G3-',
        bpm: 80,
      },
    ],
  },
  {
    id: 'count',
    name: 'Count to four',
    summary: 'Play in time with a steady click.',
    steps: [
      {
        kind: 'info',
        title: 'Feel the beat',
        text: [
          'Music sits on a steady pulse called the beat. Count it in fours: one, two, three, four.',
          'A plain note lasts one beat. A note with a long tail lasts two or more: pluck once and let it ring.',
          'Tap your foot. It really helps.',
        ],
        guitar: { focus: 'strings', strings: [1, 2, 3] },
      },
      {
        kind: 'sync',
        title: 'Lock in with the click',
        text: [
          'Pluck open string 2 (B) together with each click. Keep going until the ring fills.',
          'This also measures the sound delay on your computer, so your timing is judged fairly.',
        ],
      },
      {
        kind: 'play',
        mode: 'beat',
        title: 'Open strings in time',
        text: ['Now the notes keep moving. You get four clicks first. Pluck as each note crosses the line.'],
        chart: 'G3 G3 G3 G3 | B3 B3 B3 B3 | E4 E4 E4 E4 | B3- G3- | G3 B3 E4 B3 | E4 B3 G3-',
        bpm: 60,
      },
    ],
  },
  {
    id: 'first-finger',
    name: 'First finger down',
    summary: 'Press your first two frets: C and F.',
    steps: [
      {
        kind: 'info',
        title: 'Meet C',
        text: [
          'Put your index finger on string 2, in the first fret. Press right behind the metal wire, not on top of it.',
          'Use your fingertip and keep the thumb behind the neck. Then pluck string 2. That is C.',
          'If it buzzes, slide closer to the wire or press a little harder. Sore fingertips are normal at first and pass within weeks. Rest when they hurt.',
        ],
        guitar: { focus: 'frets', fingers: [{ string: 2, fret: 1, finger: 1 }] },
      },
      {
        kind: 'play',
        mode: 'wait',
        title: 'B and C',
        text: ['Lift for 0, press for 1. The neck below the notes shows where your finger goes.'],
        chart: 'B3 B3 C4 C4 | B3 C4 B3 C4 | C4 C4 B3 C4',
        bpm: 76,
      },
      {
        kind: 'info',
        title: 'Meet F',
        text: [
          'Move the same finger across to string 1, first fret. Pluck string 1. That is F.',
          'This string is thin, so it needs less pressure.',
        ],
        guitar: { focus: 'frets', fingers: [{ string: 1, fret: 1, finger: 1 }] },
      },
      {
        kind: 'play',
        mode: 'wait',
        title: 'E and F, then cross over',
        text: ['The last bars swap between strings 1 and 2.'],
        chart: 'E4 E4 F4 F4 | E4 F4 E4 F4 | F4 E4 C4 B3 | C4 E4 F4 E4',
        bpm: 76,
      },
      {
        kind: 'play',
        mode: 'beat',
        title: 'Now with the click',
        text: ['Move your finger early, while the previous note is still ringing.'],
        chart: 'B3 B3 C4- | E4 E4 F4- | E4 F4 E4 C4 | B3 C4 C4-',
        bpm: 56,
      },
    ],
  },
  {
    id: 'ring-finger',
    name: 'Reach with the ring finger',
    summary: 'Two more notes on fret 3: D and G.',
    steps: [
      {
        kind: 'info',
        title: 'Meet D and high G',
        text: [
          'Your ring finger takes fret 3. On string 2 it plays D. On string 1 it plays a high G.',
          'Keep one finger per fret: index for 1, middle for 2, ring for 3. Your hand stays still and only the fingers move.',
        ],
        guitar: {
          focus: 'frets',
          fingers: [
            { string: 2, fret: 3, finger: 3 },
            { string: 1, fret: 3, finger: 3 },
          ],
        },
      },
      {
        kind: 'play',
        mode: 'wait',
        title: 'Up and down string 2',
        text: ['Leave your index finger down on C while the ring finger plays D. Coming back is then easy.'],
        chart: 'B3 C4 D4 D4 | D4 C4 B3 C4 | D4 B3 D4 C4',
        bpm: 76,
      },
      {
        kind: 'play',
        mode: 'wait',
        title: 'Up and down string 1',
        text: ['Same shape, one string over.'],
        chart: 'E4 F4 G4 G4 | G4 F4 E4 F4 | G4 E4 G4 F4',
        bpm: 76,
      },
      {
        kind: 'play',
        mode: 'beat',
        title: 'Both strings in time',
        text: ['Slow and clean beats fast and buzzy.'],
        chart: 'C4 C4 D4- | E4 F4 G4- | G4 F4 E4 D4 | C4 D4 C4-',
        bpm: 58,
      },
    ],
  },
  {
    id: 'walk',
    name: 'The five-note walk',
    summary: 'C, D, E, F, G: every note of the melody in one run.',
    steps: [
      {
        kind: 'play',
        mode: 'wait',
        title: 'Walk up, walk down',
        text: ['Say the names as you play: C, D, E, F, G. E is the open string in the middle of the walk.'],
        chart: 'C4 D4 E4 F4 | G4 F4 E4 D4 | C4 D4 E4 F4 | G4 F4 E4 D4',
        bpm: 84,
      },
      {
        kind: 'play',
        mode: 'beat',
        title: 'Walk with the band',
        text: ['Same walk, with some company. Let the long notes ring for two beats.'],
        chart: 'C4 D4 E4 F4 | G4- G4- | G4 F4 E4 D4 | C4- C4- | C4 E4 D4 F4 | E4 G4 F4 D4 | C4 E4 D4 D4 | C4=',
        chords: 'C C G C C C G C',
        bpm: 66,
      },
    ],
  },
  {
    id: 'line-one',
    name: 'Ode to Joy: the tune',
    summary: 'Learn the two lines everybody knows.',
    steps: [
      {
        kind: 'play',
        mode: 'wait',
        title: 'Line one',
        text: ['Listen first, then find the notes at your own pace. You already know all five of them.'],
        chart: LINE_1,
        bpm: 84,
      },
      {
        kind: 'play',
        mode: 'beat',
        title: 'Long, short, long',
        text: ['The line ends with a small rhythm: long, short, long. Listen to it once. You will feel it more easily than you can count it.'],
        chart: 'E4. D4_ D4- | E4. D4_ D4- | D4. C4_ C4- | D4. C4_ C4-',
        chords: 'C:2 G:2 C:2 G:2 G:2 C:2 G:2 C:2',
        bpm: 56,
      },
      {
        kind: 'play',
        mode: 'beat',
        title: 'Lines one and two',
        text: ['They are twins. Line one ends on D. Line two ends on C and sounds finished.'],
        chart: `${LINE_1} | ${LINE_2}`,
        chords: `${CHORDS_1} ${CHORDS_2}`,
        bpm: 60,
        speeds: [0.8, 1, 1.25],
      },
    ],
  },
  {
    id: 'bridge',
    name: 'Ode to Joy: the bridge',
    summary: 'The middle part, with quick pairs and one low G.',
    steps: [
      {
        kind: 'play',
        mode: 'wait',
        title: 'Find the bridge',
        text: ['The last note is open string 3, the low G. You played it in lesson 3.'],
        chart: BRIDGE,
        bpm: 80,
      },
      {
        kind: 'play',
        mode: 'beat',
        title: 'Quick pairs',
        text: ['Two notes close together share one beat. Count “one, two-and, three, four”.'],
        chart: 'D4 E4_ F4_ E4- | D4 E4_ F4_ E4- | D4 E4_ F4_ E4 C4 | D4 E4_ F4_ E4 D4',
        chords: 'G:2 C:2 G:2 C:2 G:2 C:2 G:2 E7:2',
        bpm: 52,
      },
      {
        kind: 'play',
        mode: 'beat',
        title: 'The whole bridge',
        text: ['Keep the pulse going, even if you drop a note. Catch the next one.'],
        chart: `${BRIDGE} | ${LINE_2}`,
        chords: `${CHORDS_BRIDGE} ${CHORDS_2}`,
        bpm: 60,
        speeds: [0.8, 1, 1.25],
      },
    ],
  },
  {
    id: 'song',
    name: 'Light the fire: Ode to Joy',
    summary: 'Your first full song, with the band.',
    steps: [
      {
        kind: 'play',
        mode: 'beat',
        title: SONG.title,
        text: [
          'Line one, line two, the bridge, then line two again. Pick a speed that feels easy.',
          'Clean streaks feed the fire. Keep it burning to the end.',
        ],
        chart: SONG.chart,
        chords: SONG.chords,
        bpm: SONG.bpm,
        speeds: [0.6, 0.8, 1],
      },
    ],
  },
];

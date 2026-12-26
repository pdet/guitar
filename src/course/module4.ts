import type { Lesson } from './module1';
import { learn, tell, time, times } from './steps';

const SCALE_C = 'C3 D3 E3 F3 | G3 A3 B3 C4 | D4 E4 F4 G4 | G4 F4 E4 D4 | C4 B3 A3 G3 | F3 E3 D3 C3';
const SAINTS_A = 'r C4 E4 F4 | G4= | r C4 E4 F4 | G4= | r C4 E4 F4 | G4- E4- | C4- E4- | D4=';
const SAINTS_B = 'r E4 E4 D4 | C4-. C4 | E4- G4 G4 | G4 F4- r | r r E4 F4 | G4- E4- | C4- D4- | C4=';
const GRACE_1 = 'r r G3 | C4- E4_ C4_ | E4- D4 | C4- A3 | G3- G3 | C4- E4_ C4_ | E4- D4 | G4-.';
const GRACE_2 = 'r r E4 | G4. E4_ G4_ E4_ | C4- G3 | A3. C4_ C4_ A3_ | G3- G3 | C4- E4_ C4_ | E4- D4 | C4-.';
const SLEEVES_1 = 'r r A3 | C4- D4 | E4. F#4_ E4 | D4- B3 | G3. A3_ B3 | C4- A3 | A3. G#3_ A3 | B3- G#3 | E3- A3';
const SLEEVES_2 = 'C4- D4 | E4. F#4_ E4 | D4- B3 | G3. A3_ B3 | C4. B3_ A3 | G#3. F#3_ G#3 | A3-. | A3-.';
const SLEEVES_3 = 'G4-. | G4. F#4_ E4 | D4- B3 | G3. A3_ B3 | C4- A3 | A3. G#3_ A3 | B3- G#3 | E3-.';
const SLEEVES_4 = 'G4-. | G4. F#4_ E4 | D4- B3 | G3. A3_ B3 | C4. B3_ A3 | G#3. F#3_ G#3 | A3-. | A3-.';

export const MODULE_4: Lesson[] = [
  {
    id: 'low-strings',
    name: 'The two thick strings',
    summary: 'Low notes on strings 6 and 5.',
    steps: [
      tell('Same alphabet, deeper voice', ['String 6 gives you E, F and G. String 5 gives you A, B and C. The frets are 0, 1, 3 and 0, 2, 3.', 'One finger per fret: index for fret 1, middle for fret 2, ring for fret 3.'], { focus: 'frets', fingers: [{ string: 6, fret: 1, finger: 1 }, { string: 6, fret: 3, finger: 3 }] }),
      learn('String 6', 'E, F and G. Pluck a little closer to the bridge if it sounds muddy.', 'E2 F2 G2 G2 | G2 F2 E2 F2 | G2 E2 F2 E2'),
      learn('String 5', 'A, B and C.', 'A2 B2 C3 C3 | C3 B2 A2 B2 | C3 A2 B2 A2'),
      time('Low and slow', 'Across both strings, in time.', 'E2 F2 G2 A2 | B2 C3 B2 A2 | G2 A2 B2 C3 | A2- E2-', 76, { chords: 'Em Am G Am:2 Em:2' }),
    ],
  },
  {
    id: 'middle-strings',
    name: 'The two middle strings',
    summary: 'Strings 4 and 3 close the gap.',
    steps: [
      learn('String 4', 'D, E and F at frets 0, 2 and 3.', 'D3 E3 F3 F3 | F3 E3 D3 E3 | F3 D3 E3 D3'),
      learn('String 3', 'Only two notes here: G open and A at fret 2. The next one, B, is already string 2.', 'G3 A3 G3 A3 | B3 A3 G3 A3 | B3 G3 A3 G3'),
      time('Crossing the middle', 'Move to the next string without looking at the picking hand.', 'D3 E3 F3 G3 | A3 B3 A3 G3 | F3 G3 A3 F3 | G3 E3 D3-', 76, { chords: 'Dm G F G:2 Dm:2' }),
    ],
  },
  {
    id: 'c-scale',
    name: 'The C major scale',
    summary: 'All the notes you know, in one long staircase.',
    steps: [
      learn('Up and down', 'From C on string 5 to G on string 1 and back. Say the names while you play.', SCALE_C),
      time('With the click', 'Even volume, even length. That is all scales are for.', SCALE_C, 92, { chords: 'C F:2 C:2 G G F:2 G:2 F:2 C:2' }),
      time('In pairs', 'Two notes per beat. Pick down and up in turn, whatever string comes next.', 'C3_ D3_ E3_ F3_ G3_ A3_ B3_ C4_ | D4_ E4_ F4_ G4_ G4_ F4_ E4_ D4_ | C4_ B3_ A3_ G3_ F3_ E3_ D3_ C3_ | C3=', 72, { chords: 'C G C C' }),
    ],
  },
  {
    id: 'patterns',
    name: 'Scales that sound like music',
    summary: 'Skip, repeat, turn around.',
    steps: [
      learn('Three up, one back', 'A short figure climbing the scale. This trains fingers and ears at the same time.', 'C3 D3 E3 C3 | D3 E3 F3 D3 | E3 F3 G3 E3 | F3 G3 A3 F3 | G3 A3 B3 G3 | A3 B3 C4 A3 | B3 C4 D4 B3 | C4='),
      time('Thirds', 'Skip one note, go back, skip again.', 'C3_ E3_ D3_ F3_ E3_ G3_ F3_ A3_ | G3_ B3_ A3_ C4_ B3_ D4_ C4_ E4_ | D4_ F4_ E4_ G4_ F4_ D4_ E4_ C4_ | D4 B3 C4-', 66, { chords: 'C G G G:2 C:2' }),
    ],
  },
  {
    id: 'saints-tune',
    name: 'When the Saints: the tune',
    summary: 'You strummed it. Now you sing it on the strings.',
    steps: [
      learn('First half', 'Three quick notes, then a long one.', SAINTS_A),
      learn('Second half', 'Watch the long note that starts on beat two.', SAINTS_B),
      time('When the Saints Go Marching In', 'The rest at the start counts too: one, then in.', `${SAINTS_A} | ${SAINTS_B}`, 132, { chords: 'C C C C C C C G C C C F C C:2 F:2 C:2 G:2 C' }),
    ],
  },
  {
    id: 'sharps',
    name: 'Sharps and the G major scale',
    summary: 'The notes between the notes.',
    steps: [
      tell('One fret higher', ['A sharp (♯) raises a note by one fret. F♯ on string 1 is fret 2, on string 4 it is fret 4.', 'The G major scale uses F♯ instead of F. Your pinky gets its first real job.'], { focus: 'frets', fingers: [{ string: 4, fret: 4, finger: 4 }, { string: 1, fret: 2, finger: 2 }] }),
      learn('G major', 'The scale twice in a row, from string 6 to string 1 and back.', 'G2 A2 B2 C3 | D3 E3 F#3 G3 | A3 B3 C4 D4 | E4 F#4 G4- | G4 F#4 E4 D4 | C4 B3 A3 G3 | F#3 E3 D3 C3 | B2 A2 G2-'),
      time('Down the hill', 'In time, with the pinky awake.', 'G3 F#3 E3 D3 | E3 F#3 G3- | B3 A3 G3 F#3 | G3= | D4 C4 B3 A3 | B3 C4 D4- | G4 F#4 E4 D4 | G3=', 92, { chords: 'G C:2 G:2 D G G G G:2 D:2 G' }),
    ],
  },
  {
    id: 'grace-tune',
    name: 'Amazing Grace: the tune',
    summary: 'Long notes and little ornaments.',
    steps: [
      learn('Lines one and two', 'Let every long note ring until the next one.', GRACE_1, { meter: 3 }),
      learn('Lines three and four', 'The high point of the song comes right at the start.', GRACE_2, { meter: 3 }),
      time('Amazing Grace', 'Three beats in a bar. Breathe where a singer would.', `${GRACE_1} | ${GRACE_2}`, 92, { meter: 3, chords: 'C C C F C C C G G C C F C C G C' }),
    ],
  },
  {
    id: 'greensleeves',
    name: 'Light the fire: Greensleeves',
    summary: 'More than four hundred years old, and still one of the most beautiful tunes there is.',
    steps: [
      learn('The verse', 'G♯ is fret 1 on string 3. F♯ comes high, at fret 2 on string 1, and low, at fret 4 on string 4. They give the tune its old color.', `${SLEEVES_1} | ${SLEEVES_2}`, { meter: 3 }),
      learn('The refrain', 'It opens on the high G. Let it shine.', `${SLEEVES_3} | ${SLEEVES_4}`, { meter: 3 }),
      time('The verse with the band', 'Long, short, long, short.', `${SLEEVES_1} | ${SLEEVES_2}`, 108, { meter: 3, chords: 'Am Am C G Em Am Am E E Am C G Em Am E Am Am' }),
      time('Greensleeves', 'All of it. Take it slowly at first.', `${SLEEVES_1} | ${SLEEVES_2} | ${SLEEVES_3} | ${SLEEVES_4}`, 112, { meter: 3, chords: `Am Am C G Em Am Am E E Am C G Em Am E Am Am ${times(1, 'C C G Em Am Am E E C C G Em Am E Am Am')}` }),
    ],
  },
];

import type { Lesson } from './module1';
import { hand, learn, tell, time, times } from './steps';

/** Fills a picking pattern with chords. `b` is the lowest string of the chord. */
const BASS: Record<string, string> = { C: 's5', Am: 's5', A: 's5', G: 's6', Em: 's6', E: 's6', D: 's4', Dm: 's4', F: 's4' };
const pick = (pattern: string, chords: string) =>
  chords
    .split(' ')
    .map((c) => `{${c}} ${pattern.replaceAll('b', BASS[c]!)}`)
    .join(' | ');

const QUARTERS = 'b s3 s2 s1';
const ROLL = 'b_ s3_ s2_ s1_ s2_ s1_ s2_ s3_';
const SIX = 'b s3 s2 s1 s2 s3';
const PINCH = 'b+s1 s3 s2 s3';
const RISING = 'Am C D F Am C E E Am C D F Am E Am E';

/** Travis picking: the thumb rocks between two strings while two fingers fill the gaps. */
const TRAVIS: Record<string, string> = {
  C: '{C} s5+s1 s4_ s2_ s5_ s3_ s4',
  Am: '{Am} s5+s1 s4_ s2_ s5_ s3_ s4',
  G: '{G} s6+s1 s4_ s2_ s6_ s3_ s4',
  D: '{D} s4+s1 5/0_ s2_ s4_ s3_ 5/0',
};
const travis = (chords: string) => chords.split(' ').map((c) => TRAVIS[c]!).join(' | ');

const ODE_1 = '5/3+1/0 1/0 1/1 1/3(4) | 6/3+1/3(4) 1/1 1/0 2/3(4) | 5/3+2/1 2/1 2/3(4) 1/0 | 6/3+1/0. 2/3(4)_ 2/3(4)-';
const ODE_2 = '5/3+1/0 1/0 1/1 1/3(4) | 6/3+1/3(4) 1/1 1/0 2/3(4) | 5/3+2/1 2/1 2/3(4) 1/0 | 6/3+2/3(4). 2/1_ 5/3+2/1-';

const FAIR_1 = '{Am} s5+s3 s4 s3 | s5+s1 s3 s1 | {} 6/3+2/0. 2/1_ 2/0 | {Am} s5+s3 s4 s3 | {C} s5 s1 1/3(4) | {} 5/0+1/5(4) 3/2(1) 1/3(2) | 4/0+1/0 1/2(1) 2/3(2) | {Am} s5+s1 s3 s2';
const FAIR_2 =
  '{Am} s5 s3 {} 1/5(4) | 5/0+1/5(4) 3/2(1) 1/5(4) | {C} s5+1/3(4) s3 s1 | s5+s1 2/3(4) s2 | {G} s6+s2 s3- | {Am} s5+s3 s4 s1 | {} 6/3+2/3(4) 4/0 2/1 | 6/3+2/0 3/2 3/0 | {Am} s5+s3 s4 s3 | s5+s3-.';

export const MODULE_5: Lesson[] = [
  {
    id: 'pima',
    name: 'Thumb and three fingers',
    summary: 'Put the pick away. Every finger gets its own string.',
    steps: [
      tell('Who plays what', ['The thumb takes care of the three thick strings. The index finger plays string 3, the middle finger string 2, and the ring finger string 1.', 'Rest your forearm on the guitar and let the hand hang loosely over the hole. The thumb points a little toward the neck.'], hand('Em'), ['Em']),
      learn('One finger, one string', 'Curl each finger gently into the palm. No plucking outward.', times(2, pick(QUARTERS, 'Em')) + ' | s6 s1 s2 s3', { boxes: ['Em'] }),
      learn('The thumb travels', 'Only the thumb changes strings. The three fingers stay at home.', pick(QUARTERS, 'C G Am D'), { boxes: ['C', 'G', 'Am', 'D'] }),
      time('Broken chords', 'Let all strings ring into each other. It should sound like a harp.', pick(QUARTERS, 'C Am D G C Am D G'), 100, { chords: 'C Am D G C Am D G' }),
    ],
  },
  {
    id: 'roll',
    name: 'The rolling wave',
    summary: 'Up the strings and back, without a break.',
    steps: [
      learn('Up and back', 'Thumb, index, middle, ring, middle, ring, middle, index.', times(2, pick(ROLL, 'C')), { boxes: ['C'] }),
      time('Roll on', 'Slow and even beats fast and bumpy. Listen for the quiet notes and bring them up.', pick(ROLL, 'C C Am Am'), 66, { chords: 'C C Am Am' }),
      time('Waves with changes', 'Change chords while the last string still rings.', pick(ROLL, 'C G Am Em C G Am Em'), 72, { chords: 'C G Am Em C G Am Em' }),
    ],
  },
  {
    id: 'rising-pick',
    name: 'House of the Rising Sun, picked',
    summary: 'The song you strummed, now in rolling sixes.',
    steps: [
      learn('Six notes a bar', 'Thumb, index, middle, ring, middle, index. The thumb finds the lowest note of each chord.', pick(SIX, 'Am C D F'), { meter: 6, boxes: ['Am', 'C', 'D', 'F'] }),
      time('The first half', 'Eight bars. E starts on the thickest string.', pick(SIX, 'Am C D F Am C E E'), 168, { meter: 6, chords: 'Am C D F Am C E E' }),
      time('House of the Rising Sun', 'All sixteen bars. Give the thumb a little extra weight.', pick(SIX, RISING), 186, { meter: 6, chords: RISING }),
    ],
  },
  {
    id: 'pinch',
    name: 'The pinch',
    summary: 'Two strings at the same moment.',
    steps: [
      tell('Thumb meets finger', ['Until now every note came alone. A pinch plays a low and a high string together: the thumb pushes down while a finger pulls up, as if picking up a coin.', 'On the neck, two gems side by side belong together.'], hand('C'), ['C']),
      learn('Pinch and answer', 'Pinch, then fill in with strings 3 and 2.', pick(PINCH, 'C C G G'), { boxes: ['C', 'G'] }),
      time('Pinch in time', 'Both notes should land as one sound.', pick(PINCH, 'C Am D G C Am D G'), 92, { chords: 'C Am D G C Am D G' }),
    ],
  },
  {
    id: 'ode-duo',
    name: 'Ode to Joy for one guitar and two voices',
    summary: 'Your first song returns, with its own bass.',
    steps: [
      learn('The first line', 'The ring finger holds the bass note and the pinky reaches for the high ones. Only the first beat of a bar is a pinch.', ODE_1),
      learn('The second line', 'Same idea, with a different ending.', ODE_2),
      time('Ode to Joy, solo guitar', 'No band this time. You are the band.', `${ODE_1} | ${ODE_2}`, 84),
    ],
  },
  {
    id: 'thumb',
    name: 'The rocking thumb',
    summary: 'A steady bass that never stops.',
    steps: [
      tell('The engine', ['In the next style the thumb is the drummer. It rocks between two strings, on every beat, whatever the fingers do.', 'Practice it until you can talk while you play it. That is a serious test.'], hand('C'), ['C', 'G', 'D']),
      learn('Rock between two strings', 'For D, the second bass note is the open string 5.', '{C} s5 s4 s5 s4 | {G} s6 s4 s6 s4 | {Am} s5 s4 s5 s4 | {D} s4 5/0 s4 5/0', { boxes: ['C', 'G', 'Am', 'D'] }),
      time('Keep the engine running', 'One finger joins in between, on string 2.', '{C} s5 s4_ s2_ s5 s4_ s2_ | {C} s5 s4_ s2_ s5 s4_ s2_ | {G} s6 s4_ s2_ s6 s4_ s2_ | {C} s5 s4_ s2_ s5 s4_ s2_', 80, { chords: 'C C G C' }),
    ],
  },
  {
    id: 'travis',
    name: 'Travis picking',
    summary: 'The pattern behind countless folk songs.',
    steps: [
      learn('Take it apart', 'Pinch, thumb, middle, thumb, index, thumb. Play it so slowly that you cannot get it wrong.', times(2, travis('C')), { boxes: ['C'] }),
      time('Put it together', 'The thumb still plays every beat.', times(4, travis('C')), 72, { chords: 'C C C C' }),
      time('On the move', 'Once it runs by itself, you can sing over it.', travis('C G Am G C G D G'), 80, { chords: 'C G Am G C G D G' }),
    ],
  },
  {
    id: 'scarborough',
    name: 'Light the fire: Scarborough Fair',
    summary: 'Tune, bass and harmony, all from your two hands.',
    steps: [
      learn('The first two lines', 'The tune is always the highest note. The rest whispers underneath. In bar six the hand moves up for the high A at fret 5.', FAIR_1, { meter: 3, boxes: ['Am', 'C'] }),
      learn('The last two lines', 'Up to fret 5 again, then the hand comes home.', FAIR_2, { meter: 3, boxes: ['Am', 'C', 'G'] }),
      time('Scarborough Fair', 'An old English ballad. Play it like a story, not like an exercise.', `${FAIR_1} | ${FAIR_2}`, 104, { meter: 3 }),
    ],
  },
];

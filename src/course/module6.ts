import type { Lesson } from './module1';
import { GENTLE, hand, learn, strum, tell, time, times } from './steps';

const FOUR = 'x x x x';
const HALVES = 'x- x-';
const EIGHTHS = 'x_ x_ x_ x_ x_ x_ x_ x_';
const CAMPFIRE = 'x x_ x^_ r_ x^_ x_ x^_';
const SHUFFLE = 'xT x^t xT x^t xT x^t xT x^t';
const CANON = 'D A Bm F#m G D G A';
const BLUES = 'A7:5 A7:5 A7:5 A7:5 D7:5 D7:5 A7:5 A7:5 E7:7 D7:5 A7:5 E7:7';
const BLUES_BAND = 'A7 A7 A7 A7 D7 D7 A7 A7 E7 D7 A7 E7';
/** Auld Lang Syne: eight bars, the seventh split between two chords. */
const syne = (pattern: string, split: string) => `${strum(pattern, 'A E F#m D A E')} | ${split} | ${strum(pattern, 'A')}`;
const SYNE_BAND = 'A E F#m D A E Bm:2 E:2 A';

export const MODULE_6: Lesson[] = [
  {
    id: 'power',
    name: 'Power chords',
    summary: 'Three strings, two notes, a lot of attitude.',
    steps: [
      tell('Neither happy nor sad', ['A power chord leaves out the note that makes a chord major or minor. That is why it fits almost anywhere.', 'Strum only the strings in the picture. Let the index finger touch the thinner strings lightly, so they stay quiet.'], hand('E5'), ['E5', 'A5', 'D5']),
      learn('Three open power chords', 'The arrows are short now: three strings each. For D5 the ring finger sits one fret higher.', strum(HALVES, 'E5 A5 D5 A5'), { boxes: ['E5', 'A5', 'D5'] }),
      time('Drive', 'All downstrokes, short and firm. Rest the edge of your hand near the bridge for a darker sound.', strum(EIGHTHS, 'E5 E5 A5 E5 D5 A5 E5 E5'), 84, { chords: 'E5 E5 A5 E5 D5 A5 E5 E5' }),
    ],
  },
  {
    id: 'power-move',
    name: 'One shape for every key',
    summary: 'Slide the shape along the neck and the chord changes its name.',
    steps: [
      tell('The lowest note gives the name', ['Put the index finger on string 6 at fret 3, which is G, and you have G5. At fret 5 it is A5, at fret 1 it is F5.', 'The same shape works from string 5: fret 3 is C5.'], hand('G5'), ['F5', 'G5', 'C5']),
      learn('Up and down the neck', 'Keep the shape frozen and move the whole arm.', strum(HALVES, 'F5 G5 A5:5 G5 C5 G5'), { boxes: ['F5', 'G5', 'A5:5', 'C5'] }),
      time('Garage band', 'Jump on time, even if the landing is rough.', strum(FOUR, 'G5 C5 G5 F5 G5 C5 F5 G5'), 100, { chords: 'G5 C5 G5 F5 G5 C5 F5 G5' }),
    ],
  },
  {
    id: 'barre-feel',
    name: 'One finger, six strings',
    summary: 'Learn the barre where it is easiest: at fret 5.',
    steps: [
      tell('It is not about strength', ['A barre is one finger lying across all strings. Roll it slightly onto its bony edge, keep it close to the wire, and let the weight of your arm pull it in. The thumb does not have to squeeze.', 'Strings are softer in the middle of the neck, so start at fret 5. If your hand burns, stop and shake it out. A few minutes a day is plenty.'], hand('Am:5'), ['Am:5']),
      learn('Listen to each string', 'This is Am again, in a new place. Roll the finger until every string speaks.', '{Am:5} s6 s5 s4 s3 | s2 s1 s2 s3 | s4 s5 s6 s6', { boxes: ['Am:5'] }),
      learn('Press and release', 'Strum on one and three. Relax the hand on two and four, so that the chord stops. The barre only has to hold while you strum.', times(2, '[Am:5] r [Am:5] r'), { boxes: ['Am:5'] }),
      time('Walk it down', 'The same shape at frets 5, 3 and 2: Am, Gm and F♯m. Strum on one and three, then let go on four and travel.', strum('x- x r', 'Am:5 Gm:3 F#m Gm:3 Am:5 Gm:3 F#m F#m'), 72, { chords: 'Am Gm F#m Gm Am Gm F#m F#m' }),
    ],
  },
  {
    id: 'f-barre',
    name: 'The big F',
    summary: 'The chord that separates campers from guitarists.',
    steps: [
      tell('E with a moving nut', ['Look closely: in front of the barre sits the shape of E, played with the other three fingers. Your index finger replaces the nut.', 'This works at every fret. At fret 1 it is F, at fret 3 it is G.'], hand('F:barre'), ['F:barre', 'E']),
      learn('Check every string', 'String 3 is the only one under the middle finger. The barre takes strings 6, 2 and 1.', '{F:barre} s6 s5 s4 s3 | s2 s1 s2 s3 | {} [F:barre]- [F:barre]-', { boxes: ['F:barre'] }),
      learn('In and out', 'From C, let the ring finger lead. It stays on string 5.', strum(HALVES, 'C F:barre C F:barre Am F:barre'), { boxes: ['C', 'F:barre', 'Am'] }),
      time('C, G, Am, F', 'Four famous chords, and you now own all of them.', strum(FOUR, 'C G Am F:barre C G Am F:barre'), 72, { chords: 'C G Am F C G Am F' }),
    ],
  },
  {
    id: 'minor-barre',
    name: 'Bm, F♯m and C♯m',
    summary: 'The minor barre chords that songs keep asking for.',
    steps: [
      tell('Am with a moving nut', ['Slide the shape of Am up by two frets, put the barre behind it, and it becomes Bm. At fret 4 it is C♯m.', 'The barre covers five strings. The tip of the finger mutes string 6.'], hand('Bm'), ['Bm', 'F#m', 'C#m']),
      learn('Meet Bm', 'Strum from string 5.', '{Bm} s5 s4 s3 s2 | s1 s2 s3 s4 | {} [Bm]- [Bm]-', { boxes: ['Bm'] }),
      learn('Bm and F♯m', 'Both live at fret 2, so the barre stays. Ring finger and pinky move over by one string, and the middle finger lifts for F♯m.', strum(HALVES, 'Bm F#m Bm F#m A F#m'), { boxes: ['Bm', 'F#m', 'A'] }),
      time('D, Bm, G, A', 'A classic from the fifties.', strum(FOUR, 'D Bm G A D Bm G A'), 76, { chords: 'D Bm G A D Bm G A' }),
      time('A, C♯m, F♯m, E', 'Two barre chords between two open ones.', strum(FOUR, 'A C#m F#m E A C#m F#m E'), 72, { chords: 'A C#m F#m E A C#m F#m E' }),
    ],
  },
  {
    id: 'a-shape',
    name: 'Major chords from string 5',
    summary: 'B, C and D with the second barre shape.',
    steps: [
      tell('A with a moving nut', ['The shape of A slides too. Many players flatten the ring finger over strings 4, 3 and 2 instead of using three fingers. Try both.', 'With two shapes you can play every major chord in two places on the neck.'], hand('B'), ['B', 'C:3', 'D:5']),
      learn('Three stops', 'Fret 2 is B, fret 3 is C, fret 5 is D.', strum(HALVES, 'B C:3 D:5 C:3 B B'), { boxes: ['B', 'C:3', 'D:5'] }),
      time('Two shapes, little movement', 'G at fret 3 and C at fret 3: the barre stays where it is.', strum(FOUR, 'G:3 C:3 G:3 D:5 G:3 C:3 D:5 G:3'), 72, { chords: 'G C G D G C D G' }),
    ],
  },
  {
    id: 'colors',
    name: 'Chords with color',
    summary: 'Small changes that make plain chords glow.',
    steps: [
      tell('Lift one, add one', ['Cmaj7 is C without the index finger. Am7 is Am without the ring finger. Dsus4 is D with the pinky added.', 'Most of them are easier than the plain chords, and all sound more grown-up.'], hand('Cmaj7'), ['Cmaj7', 'Am7', 'Fmaj7', 'Dsus4']),
      learn('Soft and dreamy', 'No hurry. Listen to each one.', strum(HALVES, 'Cmaj7 Am7 Fmaj7 Cmaj7'), { boxes: ['Cmaj7', 'Am7', 'Fmaj7'] }),
      learn('Tension and release', 'Dsus4 leans, D resolves.', times(2, '[Dsus4]- [D]-') + ' | [Asus4]- [A]- | [Esus4]- [E]-', { boxes: ['Dsus4', 'D', 'Asus4', 'A', 'Esus4', 'E'] }),
      time('Late evening', 'The campfire pattern with better wine.', strum(CAMPFIRE, 'Cmaj7 Am7 Fmaj7 G Cmaj7 Am7 Fmaj7 G'), 80, { chords: 'Cmaj7 Am7 Fmaj7 G Cmaj7 Am7 Fmaj7 G' }),
    ],
  },
  {
    id: 'canon-chords',
    name: 'The Canon progression',
    summary: 'Eight chords from about 1700 that pop music never gave back.',
    steps: [
      learn('Learn the circle', 'Johann Pachelbel wrote these for three violins. Two of the eight are barre chords.', strum(HALVES, CANON), { boxes: ['D', 'A', 'Bm', 'F#m', 'G'] }),
      time('Once around', 'Straight strums, clean changes.', strum(FOUR, CANON), 76, { chords: CANON }),
      time('Canon by the campfire', 'The campfire pattern, twice around the circle.', times(2, strum(CAMPFIRE, CANON)), 84, { chords: times(2, CANON).replaceAll(' | ', ' ') }),
    ],
  },
  {
    id: 'blues-a',
    name: 'Blues in A, no open strings',
    summary: 'The twelve bars again, in shapes you can move to any key.',
    steps: [
      learn('Two shapes, three chords', 'A7 from string 6 at fret 5. D7 and E7 from string 5, at frets 5 and 7.', strum(HALVES, 'A7:5 D7:5 A7:5 E7:7 D7:5 A7:5'), { boxes: ['A7:5', 'D7:5', 'E7:7'] }),
      time('The map in A', 'Strum on one and three. Relax the hand on two and four, and the chord stops by itself. Now you control the length.', strum('x r x r', BLUES), 92, { chords: BLUES_BAND }),
      time('Barre blues', 'The shuffle from module 3, all barre. This is a workout.', strum(SHUFFLE, BLUES), 80, { chords: BLUES_BAND }),
    ],
  },
  {
    id: 'auld',
    name: 'Light the fire: Auld Lang Syne',
    summary: 'The song the whole world sings at midnight.',
    steps: [
      learn('The road map', 'Two chords in bar seven. The tune starts one beat before your first strum.', times(2, syne(HALVES, '[Bm]- [E]-')), { boxes: ['A', 'E', 'F#m', 'D', 'Bm'] }),
      time('Four in a bar', '“Should old acquaintance be forgot.” Sing it, or hum along. In bar seven Bm and E get two strums each.', times(2, syne(FOUR, '[Bm] [Bm] [E] [E]')), 88, { chords: `${SYNE_BAND} ${SYNE_BAND}`, speeds: GENTLE }),
      time('Auld Lang Syne', 'Down, down-up through both halves. Let the last chord ring.', `${syne('x x_ x^_ x x_ x^_', '[Bm] [Bm]_ [Bm]^_ [E] [E]_ [E]^_')} | ${strum('x x_ x^_ x x_ x^_', 'A E F#m D A E')} | [Bm] [Bm] [E] [E] | [A]=`, 92, {
        chords: `${SYNE_BAND} ${SYNE_BAND}`,
        speeds: GENTLE,
      }),
    ],
  },
];

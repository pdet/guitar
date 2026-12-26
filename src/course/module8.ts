import type { Lesson } from './module1';
import { learn, tell, time, times } from './steps';

const trip = (notes: string) =>
  notes
    .split(' | ')
    .map((bar) => bar.split(' ').map((n) => `${n}t`).join(' '))
    .join(' | ');

const JOY = trip('r G3 A3 B3 D4 C4 C4 E4 D4 | D4 G4 F#4 G4 D4 B3 G3 A3 B3 | C4 D4 E4 D4 C4 B3 A3 B3 G3 | F#3 G3 A3 D3 F#3 A3 C4 B3 A3 | B3 G3 A3 B3 D4 C4 C4 E4 D4 | D4 G4 F#4 G4 D4 B3 G3 A3 B3 | E3 D4 C4 B3 A3 G3 D3 G3 F#3') + ' | G3-.';

const JIG_1 = 'B3 G3 G3 D3 G3 G3 | B3 G3 B3 D4 C4 B3 | C4 A3 A3 E3 A3 A3 | C4 A3 C4 E4 D4 C4';
const JIG_2 = 'B3 G3 G3 D3 G3 G3 | B3 G3 B3 D4 C4 B3 | C4 B3 C4 A3 D4 C4 | B3 G3 G3 G3-.';

/** The full hour: the second to the fifth of the five changes. */
const CHIMES = '*3/12 *2/12 *4/7 *4/12- | *3/12 *4/7 *2/12 *3/12- | *2/12 *3/12 *4/7 *4/12- | *4/12 *4/7 *2/12 *3/12-';

const CANON = '4/0+1/2- 5/0+1/0- | 5/2+2/3(4)- 6/2(2)+2/2(3)- | 6/3+2/0- 4/0+3/2- | 6/3+2/0- 5/0+2/2-';
const CANON_FLOW =
  '4/0+1/2_ 3/2(1)_ 2/3(3)_ 3/2(1)_ 5/0+1/0_ 4/2(2)_ 3/2(3)_ 4/2(2)_ | 5/2(1)+2/3(2)_ 4/4(3)_ 3/4(4)_ 4/4(3)_ 6/2(1)+2/2(1)_ 4/4(4)_ 3/2(1)_ 4/4(4)_ | 6/3+2/0_ 4/0_ 3/0_ 4/0_ 4/0+3/2(1)_ 2/3(3)_ 1/2(2)_ 2/3(3)_ | 6/3+2/0_ 4/0_ 3/0_ 4/0_ 5/0+2/2(3)_ 4/2(1)_ 3/2(2)_ 4/2(1)_';

const MINUET_1 =
  '6/3+2/3(4) 3/0_ 3/2_ 2/0_ 2/1_ | 5/2+2/3(4) 3/0 3/0 | 5/3+1/0 2/1_ 2/3(4)_ 1/0_ 1/2_ | 5/2(1)+1/3(4) 3/0 3/0 | 5/0+2/1 2/3_ 2/1_ 2/0_ 3/2_ | 6/3+2/0 2/1_ 2/0_ 3/2_ 3/0_';
const MINUET = `${MINUET_1} | 5/0+4/4 3/0_ 3/2_ 2/0_ 3/0_ | 4/0+3/2-.`;
const MINUET_END = `${MINUET_1} | 4/0+3/2 2/0_ 3/2_ 3/0_ 4/4_ | 6/3+3/0-.`;

const NIGHT_1 = '6/3+2/3(4). 1/0_ 2/3(4) | 6/3+2/0 4/0 3/0 | 6/3+2/3(4). 1/0_ 2/3(4) | 6/3+2/0 4/0 3/0';
const NIGHT_2 = '4/0+1/5(4) 3/2(1) 1/5(4) | 4/0+1/2(2) 3/2(1) 2/3(3) | 6/3+1/3(4) 4/0 1/3(4) | 6/3+2/3(4) 4/0 3/0';
const NIGHT_3 = '5/3+1/0 3/0 1/0 | 5/3+1/3(4). 1/2(2)_ 1/0 | 6/3+2/3(4). 1/0_ 2/3(4) | 6/3+2/0 4/0 3/0';
const NIGHT_4 = '4/0+1/5(1) 3/5(1) 1/5(1) | 4/0+1/8(4). 1/5(1)_ 1/2(1) | 3/0+1/3(1) 2/0 1/3(1) | 3/0+1/7(4) 2/0 3/0';
const NIGHT_5 = '6/3(2)+1/3(4) 2/3(3) 2/0 | 4/0+2/3(4). 2/1_ 3/2 | 6/3+3/0 4/0 3/0 | 6/3+3/0-.';

/** One bar of the Romance: three notes of tune, each followed by two that rock underneath. */
const rock = (bass: string, tune: string, second = '2/0', third = '3/0') =>
  tune
    .split(' ')
    .map((n, i) => `${i ? '' : `${bass}+`}${n}t ${second}t ${third}t`)
    .join(' ');
const A_MINOR = ['2/5(1)', '3/5(1)'] as const;
const B_SEVEN = ['2/7(1)', '3/8(2)'] as const;
const ROMANCE_1 = [
  rock('6/0', '1/7(4) 1/7(4) 1/7(4)'),
  rock('6/0', '1/7(4) 1/5(2) 1/3(1)'),
  rock('6/0', '1/3(3) 1/2(2) 1/0'),
  rock('6/0', '1/0 1/3(1) 1/7(4)'),
].join(' | ');
const ROMANCE_2 = [
  rock('6/0', '1/12(4) 1/12(4) 1/12(4)'),
  rock('6/0', '1/12(4) 1/10(2) 1/8(1)'),
  rock('5/0', '1/8(4) 1/7(3) 1/5(1)', ...A_MINOR),
  rock('5/0', '1/5(1) 1/7(3) 1/8(4)', ...A_MINOR),
].join(' | ');
const ROMANCE_3 = [
  rock('6/7(1)', '1/7(1) 1/8(3) 1/7(1)', ...B_SEVEN),
  rock('6/7(1)', '1/11(4) 1/8(3) 1/7(1)', ...B_SEVEN),
  rock('6/0', '1/7(4) 1/5(2) 1/3(1)'),
  rock('6/0', '1/3(3) 1/2(2) 1/0'),
].join(' | ');
const ROMANCE_4 = [
  rock('5/2(2)', '1/2(1) 1/2(1) 1/2(1)', '2/0', '3/2(3)'),
  rock('5/2(2)', '1/2(1) 1/3(4) 1/2(1)', '2/0', '3/2(3)'),
  rock('6/0', '1/0 1/0 1/0'),
  '6/0+1/0-.',
].join(' | ');

export const MODULE_8: Lesson[] = [
  {
    id: 'triplets',
    name: 'Three in a beat',
    summary: 'Triplets, with a little help from Bach.',
    steps: [
      tell('Say “mer-ri-ly”', ['A triplet splits one beat into three equal parts. Say “merrily, merrily” in time with the click and you have it.', 'Because three is odd, a pick starts every second beat with an upstroke. Fingers have it easier: just keep alternating.'], { focus: 'strings' }),
      learn('Three by three', 'A tap of the foot on every first note.', trip('C4 D4 E4 D4 E4 F4 E4 F4 G4 F4 E4 D4 | E4 D4 C4 D4 C4 B3 C4 B3 A3 B3 C4 D4'), { bpm: 60 }),
      learn('A line without an end', 'Johann Sebastian Bach, “Jesu, Joy of Man’s Desiring”. Learn it in small bites.', JOY, { meter: 3, bpm: 60 }),
      time('Jesu, Joy of Man’s Desiring', 'No note is more important than the next. Let it flow.', JOY, 66, { meter: 3, chords: 'G G C:2 G:1 D G G C:2 D:1 G' }),
    ],
  },
  {
    id: 'jig',
    name: 'Quick feet: The Irish Washerwoman',
    summary: 'A jig to train your picking hand.',
    steps: [
      learn('First half', 'Pick down, up, down, up, whatever string comes next. The movement comes from the wrist and is tiny.', JIG_1, { meter: 6, bpm: 150 }),
      learn('Second half', 'It starts the same way and then takes the shortcut home.', JIG_2, { meter: 6, bpm: 150 }),
      time('The Irish Washerwoman', 'This is the first part of the tune. Start slowly. A jig is only fun when it is clean.', `${JIG_1} | ${JIG_2}`, 216, { meter: 6, chords: 'G G Am Am G G Am:3 D7:3 G' }),
    ],
  },
  {
    id: 'harmonics',
    name: 'Bells',
    summary: 'Natural harmonics: touch the string, do not press.',
    steps: [
      tell('Right above the wire', ['Lay a finger lightly on the string exactly above the metal wire of fret 12. Do not push it down. Pluck near the bridge and lift the finger at once.', 'You hear a clear bell. The same works at fret 7, and more quietly at fret 5.'], { focus: 'frets', labels: ['frets'], fret: 12 }),
      learn('Six bells', 'If it sounds dull, you are pressing, or you are not above the wire.', '*6/12 *5/12 *4/12 *3/12 | *2/12 *1/12 *2/12 *3/12 | *4/7 *3/7 *2/7 *3/7'),
      learn('The tower clock', 'The Westminster chimes, from the bells of Cambridge in 1793. Every note is a harmonic.', CHIMES, { meter: 5 }),
      time('Four quarters', 'Let the last bell of each group ring.', CHIMES, 72, { meter: 5 }),
    ],
  },
  {
    id: 'canon',
    name: 'Canon for one guitar',
    summary: 'Tune on top, bass below, and later a stream in between.',
    steps: [
      learn('The skeleton', 'After Johann Pachelbel. Eight pinches: the same chords you strummed in module 6, now with their tune.', CANON),
      time('Slow and wide', 'Hold every note for its full length.', times(2, CANON), 72),
      learn('Fill the space', 'The pinches stay, and quiet notes flow between them.', CANON_FLOW),
      time('Canon', 'First the skeleton, then the stream.', `${CANON} | ${CANON_FLOW} | 4/0+1/2=`, 66),
    ],
  },
  {
    id: 'minuet',
    name: 'Minuet in G',
    summary: 'Two voices in conversation.',
    steps: [
      learn('First phrase', 'From the notebook of Anna Magdalena Bach, 1725, by Christian Petzold. The bass enters on the first beat of each bar.', MINUET, { meter: 3 }),
      learn('Second phrase', 'The same words, but this time it closes the door.', MINUET_END, { meter: 3 }),
      time('Minuet in G', 'It is a dance. Light on two and three.', `${MINUET} | ${MINUET_END}`, 100, { meter: 3 }),
    ],
  },
  {
    id: 'silent-night',
    name: 'Silent Night, chord melody',
    summary: 'The guitar sings and accompanies itself.',
    steps: [
      tell('Written for a guitar', ['On Christmas Eve 1818, in a small church in Oberndorf, this song was sung for the first time. The accompaniment was a single guitar.', 'Chord melody means that the tune sits on top of the harmony, all in one part. Bring out the top note.'], { focus: 'whole' }),
      learn('Lines one and two', 'The second line climbs to fret 5.', `${NIGHT_1} | ${NIGHT_2}`, { meter: 3 }),
      learn('Line three', 'It comes twice in the song.', NIGHT_3, { meter: 3 }),
      learn('The high point', 'Up to fret 8, over open strings, and gently down again.', `${NIGHT_4} | ${NIGHT_5}`, { meter: 3 }),
      time('Silent Night', 'Quietly.', [NIGHT_1, NIGHT_2, NIGHT_3, NIGHT_3, NIGHT_4, NIGHT_5].join(' | '), 92, { meter: 3 }),
    ],
  },
  {
    id: 'sixteenths',
    name: 'Four in a beat',
    summary: 'Sixteenth notes, the fastest in this course.',
    steps: [
      learn('Slow motion', 'Speed is a side effect of calm. Play this ten times slowly before you play it once fast.', 'G3, A3, B3, C4, D4, C4, B3, A3, G3, A3, B3, C4, D4, C4, B3, A3, | G3='),
      time('Short bursts', 'Four quick notes, then a rest for the hand.', times(2, 'G3, A3, B3, C4, D4 D4, C4, B3, A3, G3 | E4, D4, C4, B3, A3 A3, B3, C4, D4, E4'), 60, { chords: 'G Am G Am' }),
      time('The long run', 'Relax the shoulder. Breathe.', 'G3, A3, B3, C4, D4, E4, F#4, G4, G4, F#4, E4, D4, C4, B3, A3, G3, | A3, B3, C4, D4, E4, F#4, G4, E4, D4, C4, B3, A3, G3, F#3, E3, D3, | G3=', 66, { chords: 'G D G' }),
    ],
  },
  {
    id: 'romance-1',
    name: 'Romance: the first page',
    summary: 'The most famous guitar piece whose composer nobody knows.',
    steps: [
      tell('Three layers', ['A Spanish piece from the nineteenth century. The ring finger sings the tune on string 1, middle and index finger rock underneath, and the thumb plays one bass note per bar.', 'Practice the picking hand on open strings until it runs like water.'], { focus: 'strings' }),
      learn('The picking hand alone', 'Only open strings. Bring out the first note of each three.', times(2, rock('6/0', '1/0 1/0 1/0')), { meter: 3, bpm: 60 }),
      learn('Bars one to four', 'The tune walks down from fret 7 and climbs back up.', ROMANCE_1, { meter: 3, bpm: 60 }),
      learn('Bars five to eight', 'All the way to fret 12, then a small barre at fret 5.', ROMANCE_2, { meter: 3, bpm: 60 }),
      time('The first page', 'Sing the tune in your head.', `${ROMANCE_1} | ${ROMANCE_2}`, 60, { meter: 3 }),
    ],
  },
  {
    id: 'romance-2',
    name: 'Romance: the second page',
    summary: 'The stretch at fret 7, and the way home.',
    steps: [
      learn('Bars nine to twelve', 'A barre at fret 7. The pinky reaches for fret 11. If it hurts, stop and come back tomorrow.', ROMANCE_3, { meter: 3, bpm: 60 }),
      learn('Bars thirteen to sixteen', 'Back in first position. Let the last chord ring until it is gone.', ROMANCE_4, { meter: 3, bpm: 60 }),
      time('The second page', 'Keep the rocking even through the barre.', `${ROMANCE_3} | ${ROMANCE_4}`, 60, { meter: 3 }),
    ],
  },
  {
    id: 'romance',
    name: 'Light the fire: Romance',
    summary: 'Your concert piece.',
    steps: [
      tell('Before you begin', ['Eight modules ago you plucked a single open string. Now the hall is quiet and everybody looks at you.', 'Breathe out. Hear the first bar in your head. Then play.'], { focus: 'whole' }),
      time('Romance', 'Take all the time you need. There is no band, only you.', [ROMANCE_1, ROMANCE_2, ROMANCE_3, ROMANCE_4].join(' | '), 66, { meter: 3 }),
    ],
  },
];

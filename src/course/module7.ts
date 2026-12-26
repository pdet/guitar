import type { Lesson } from './module1';
import { learn, tell, time, times } from './steps';

const BOX_UP = '6/5 6/8 5/5 5/7 | 4/5 4/7 3/5 3/7 | 2/5 2/8 1/5 1/8';
const BOX_DOWN = '1/8 1/5 2/8 2/5 | 3/7 3/5 4/7 4/5 | 5/7 5/5 6/8 6/5';
const ODE_HIGH = '1/7(1) 1/7(1) 1/8(2) 1/10(4) | 1/10(4) 1/8(2) 1/7(1) 1/5(3) | 1/3(1) 1/3(1) 1/5(3) 1/7(1) | 1/7(1). 1/5(3)_ 1/5(3)-';
const ODE_HIGH_END = '1/7(1) 1/7(1) 1/8(2) 1/10(4) | 1/10(4) 1/8(2) 1/7(1) 1/5(3) | 1/3(1) 1/3(1) 1/5(3) 1/7(1) | 1/5(3). 1/3(1)_ 1/3(1)-';
/** Written for this course. */
const SOLO = [
  '3/5T h3/7t 2/5 2/8T 2/5t 3/7',
  '3/5T h3/7t 3/5T 4/7t 4/7-',
  '3/5T h3/7t 2/5 2/8T 2/5t 1/5',
  '1/8T p1/5t 2/8 2/5-',
  '3/5(3) ~3/7(3) 2/5T 2/8t 2/5',
  '3/7T p3/5t 4/7 4/7-',
  '3/5T h3/7t 2/5 2/8T 2/5t 3/7',
  '3/5T h3/7t 3/5T 4/7t 4/7-',
  '2/5 2/8 1/5T 1/8t 1/5',
  '2/8T p2/5t 3/7 3/5T 4/7t 4/7',
  '3/7T 3/8t 2/5 2/8T 2/5t 3/7',
  '3/5T 4/7t 4/5T 5/7t 4/7-',
];
const BLUES = 'A7 A7 A7 A7 D7 D7 A7 A7 E7 D7 A7 A7';

export const MODULE_7: Lesson[] = [
  {
    id: 'string-one-up',
    name: 'All the way up one string',
    summary: 'From the open string to fret 12.',
    steps: [
      tell('Leave home', ['So far your tunes have lived at the first few frets. The same notes go on above them: after G at fret 3 comes A at fret 5, then B, C, D, and at fret 12 the open string again, one octave higher.', 'Many guitars have dots at frets 3, 5, 7, 9 and 12. Steer by them. Without dots, start from fret 12: it is the middle of the string.', 'The app hears the pitch, not the string. Where a note exists in two places, only you know if you took the one shown here.'], { focus: 'frets', labels: ['frets'], fret: 12 }),
      learn('Climb string 1', 'Shift the whole hand, thumb included. Look at the target fret, not at your fingers.', '1/0 1/1(1) 1/3(3) 1/5(1) | 1/7(3) 1/8(4) 1/10(1) 1/12(3) | 1/12(3) 1/10(1) 1/8(4) 1/7(3) | 1/5(1) 1/3(3) 1/1(1) 1/0'),
      learn('An old friend, higher up', 'Ode to Joy on one single string.', ODE_HIGH),
      time('Ode to Joy at fret 7', 'Shift early, during the note before.', `${ODE_HIGH} | ${ODE_HIGH_END}`, 80, { chords: 'G D G G:2 D:2 G D G D:2 G:2' }),
    ],
  },
  {
    id: 'penta',
    name: 'The pentatonic box',
    summary: 'Five notes that never sound wrong.',
    steps: [
      tell('Two notes per string', ['The minor pentatonic scale is the home of blues, rock and folk solos. At fret 5 it starts on A.', 'Index finger for fret 5, ring finger for fret 7, pinky for fret 8. The hand stays put.'], { focus: 'frets', labels: ['frets'], fret: 5, fingers: [{ string: 6, fret: 5, finger: 1 }, { string: 6, fret: 8, finger: 4 }, { string: 5, fret: 7, finger: 3 }, { string: 5, fret: 5, finger: 1 }] }),
      learn('Up the box', 'Learn the picture, not the note names.', BOX_UP, { position: 5 }),
      learn('And down again', 'The pinky leads on the thin strings.', BOX_DOWN, { position: 5 }),
      time('Up and down in time', 'Then try it with your eyes closed.', `${BOX_UP} | ${BOX_DOWN}`, 96, { position: 5, chords: 'Am Am Am Am Am Am' }),
    ],
  },
  {
    id: 'phrases',
    name: 'From scale to music',
    summary: 'Short phrases, with room to breathe.',
    steps: [
      learn('Question', 'A short phrase that ends in the air.', '3/7 2/5 2/8 2/5 | 3/7 3/5 3/7-', { position: 5 }),
      learn('Answer', 'A short phrase that comes home to A.', '3/7 3/5 4/7 3/5 | 4/7 4/5 4/7-', { position: 5 }),
      time('Talk to the band', 'The rests are part of the music. Do not fill them.', times(2, '3/7_ 2/5_ 2/8 2/5 r | 3/7_ 3/5_ 3/7 r- | 3/7_ 3/5_ 4/7 3/5 r | 4/7_ 4/5_ 4/7 r-'), 88, { position: 5, chords: times(2, 'Am C G Am').replaceAll(' | ', ' ') }),
    ],
  },
  {
    id: 'hammer',
    name: 'Hammer-ons',
    summary: 'One pluck, two notes.',
    steps: [
      tell('Let the fretting hand speak', ['Pluck the first note. Then drop the next finger onto the string like a little hammer, without plucking again.', 'Speed matters more than force. Land right behind the wire.'], { focus: 'frets', labels: ['frets'], fret: 5, fingers: [{ string: 3, fret: 5, finger: 1 }, { string: 3, fret: 7, finger: 3 }] }),
      learn('Drop the ring finger', 'Hold the index finger down the whole time.', '3/5 h3/7 3/5 h3/7 | 4/5 h4/7 4/5 h4/7 | 5/5 h5/7 5/5 h5/7', { position: 5 }),
      time('Hammer in time', 'The second note should be as loud as the first.', times(2, '3/5_ h3/7_ 2/5 3/5_ h3/7_ 2/5 | 4/5_ h4/7_ 3/5 4/5_ h4/7_ 3/5'), 76, { position: 5, chords: 'Am G Am G' }),
    ],
  },
  {
    id: 'pull',
    name: 'Pull-offs',
    summary: 'The way back.',
    steps: [
      learn('Pull away', 'Put both fingers down first. Pluck, then pull the upper finger off with a tiny snap toward the floor.', '3/7 p3/5 3/7 p3/5 | 2/8 p2/5 2/8 p2/5 | 1/8 p1/5 1/8 p1/5', { position: 5 }),
      learn('Down the stairs', 'Pull off on each string.', '1/8_ p1/5_ 2/8_ p2/5_ 3/7_ p3/5_ 4/7 | 1/8_ p1/5_ 2/8_ p2/5_ 3/7_ p3/5_ 4/7', { position: 5 }),
      time('Both ways', 'Hammer up, pull down.', times(2, '3/5_ h3/7_ 2/5 2/8_ p2/5_ 3/7 | 3/7_ p3/5_ 4/7 4/5_ h4/7_ 4/7'), 76, { position: 5, chords: 'Am Am Am Am' }),
    ],
  },
  {
    id: 'slide',
    name: 'Slides',
    summary: 'Glide from note to note like a voice.',
    steps: [
      learn('Keep the pressure', 'Pluck once and travel along the string without letting go.', '3/5(1) ~3/7(1) 3/7(3) ~3/5(3) | 2/5(1) ~2/8(1) 2/8(4) ~2/5(4) | 4/5(1) ~4/7(1) 4/7(3) ~4/5(3)'),
      time('Slide and answer', 'Arrive exactly on the beat.', times(2, '3/5(1) ~3/7(1) 2/5(1) 2/8(4) | 2/5(1) 3/7(3) ~3/5(3) 4/7(3)'), 84, { chords: 'Am Am Am Am' }),
    ],
  },
  {
    id: 'blue-note',
    name: 'The blue note',
    summary: 'One extra note between the notes.',
    steps: [
      tell('A little poison', ['Add one note between D and E and the scale turns blue. It is at fret 8 on string 3, and at fret 6 on string 5.', 'Never rest on it. Pass through.'], { focus: 'frets', labels: ['frets'], fret: 5, fingers: [{ string: 3, fret: 7, finger: 3 }, { string: 3, fret: 8, finger: 4 }, { string: 5, fret: 6, finger: 2 }] }),
      learn('Through the blue', 'Low strings, then high strings.', '5/5 5/6 5/7 4/5 | 4/7 3/5 3/7 3/8 | 2/5 3/8 3/7 3/5 | 4/7=', { position: 5 }),
      time('Blue walk', 'Long, short. Same limp as in the shuffle.', times(2, '3/7T 3/8t 2/5 2/8T 2/5t 3/7 | 3/8T 3/7t 3/5 4/7-'), 80, { position: 5, chords: 'A7 A7 D7 A7' }),
    ],
  },
  {
    id: 'second-box',
    name: 'The next box',
    summary: 'The same five notes, higher up.',
    steps: [
      learn('Box two', 'It begins where the first one ends. The index finger covers fret 7, the pinky fret 10.', '6/8 6/10 5/7 5/10 | 4/7 4/10 3/7 3/9 | 2/8 2/10 1/8 1/10 | 1/10 1/8 2/10 2/8', { position: 7 }),
      learn('Through the door', 'A slide on string 2 carries you from one box into the other.', '3/7(3) 2/5(1) 2/8(4) ~2/10(4) | 1/8(2) 1/10(4) 1/8(2) 2/10(4) | 2/8(2) 3/9(3) 3/7(1) 2/8(2) | 3/7(1)='),
      time('Two rooms', 'Start low, end high.', '3/5(1)_ h3/7(3)_ 2/5(1) 2/8(4) ~2/10(4) | 1/8(2) 1/10(4) 1/8(2)- | 2/10(4) 2/8(2) 3/9(3) 3/7(1) | 2/10(4)=', 84, { chords: 'Am C G Am' }),
    ],
  },
  {
    id: 'ember-blues',
    name: 'Light the fire: Ember Blues',
    summary: 'A twelve-bar solo, written for you.',
    steps: [
      learn('Bars one to four', 'Hammer into the phrase, then let it fall.', SOLO.slice(0, 4).join(' | '), { position: 5 }),
      learn('Bars five to eight', 'A slide opens the second line.', SOLO.slice(4, 8).join(' | '), { position: 5 }),
      learn('Bars nine to twelve', 'The last bars pass through the blue note.', SOLO.slice(8).join(' | '), { position: 5 }),
      time('Ember Blues', 'Stand up if you can. Solos sound better standing.', SOLO.join(' | '), 80, { position: 5, chords: BLUES }),
    ],
  },
];

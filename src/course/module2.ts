import type { Lesson } from './module1';
import { GENTLE, hand, learn, strum, tell, time, times } from './steps';

const FOUR = 'x x x x';
const HALVES = 'x- x-';
/** Amazing Grace, 3/4, one chord per bar. */
const GRACE = 'G G C G G G D D G G C G G D G G';
/** When the Saints Go Marching In. */
const SAINTS = 'G G G G G G D D G G7 C C G D G G';

export const MODULE_2: Lesson[] = [
  {
    id: 'em',
    name: 'Your first chord: Em',
    summary: 'Two fingers, six strings, one big sound.',
    steps: [
      tell('Reading a chord picture', ['This is the neck standing upright. The orange line, the thickest, is string 6. Dots show where to press and with which finger. A ring means play that string open. A cross means leave it out.', 'Em needs only your middle and ring finger, side by side at fret 2.'], hand('Em'), ['Em']),
      learn('One string at a time', 'Hold Em and pluck each string by itself. If one buzzes or sounds dull, press closer to the metal wire and keep your fingertips upright.', '{Em} s6 s5 s4 s3 | s2 s1 s1 s2 | s3 s4 s5 s6', { boxes: ['Em'] }),
      learn('Strum it', ['Brush all six strings in one relaxed movement, from the thickest down to the thinnest. The arm falls, the wrist stays loose.', 'Each orange arrow is one strum. The thick string is on top, just as you see it when you look down at your guitar.'], times(2, '[Em] [Em] [Em] [Em]'), { boxes: ['Em'] }),
      time('Strum with the click', 'One strum on every beat, when the arrow meets the line. The small pick shows your hand: bright when it plays, dark when it swings back in silence. Keep your arm moving like that.', times(4, '[Em] [Em] [Em] [Em]'), 80, { chords: times(4, 'Em') }),
    ],
  },
  {
    id: 'am-e',
    name: 'One shape, two chords: Am and E',
    summary: 'The same three fingers, moved across by one string.',
    steps: [
      tell('Am and E are twins', ['Look at the two pictures. It is the same hand shape. For Am it sits on the thinner strings, for E it moves over by one toward the thick side.', 'For Am leave out the thickest string. A small slip is no problem, but try to start your strum on string 5.'], hand('Am'), ['Am', 'E']),
      learn('Build Am', 'Pick through the chord first, then strum it.', '{Am} s5 s4 s3 s2 | s1 s2 s3 s4 | {} [Am] [Am] [Am] [Am]', { boxes: ['Am'] }),
      learn('Build E', 'Move all three fingers together, like a little stamp.', '{E} s6 s5 s4 s3 | s2 s1 s2 s3 | {} [E] [E] [E] [E]', { boxes: ['E'] }),
      learn('Move the stamp', 'Take your time with every change. Lift the hand only a little.', strum(HALVES, 'Am E Am E Am E'), { boxes: ['Am', 'E'] }),
      time('Am and E in time', 'If a change is late, strum anyway and let the fingers arrive. The rhythm matters more than a perfect chord.', strum(FOUR, 'Am Am E E Am Am E E'), 72, { chords: 'Am Am E E Am Am E E' }),
    ],
  },
  {
    id: 'changes',
    name: 'Smooth changes',
    summary: 'The trick that makes chord changes quick.',
    steps: [
      tell('Look for the shortest way', ['Between chords, fingers want to fly away from the neck. Keep them close, and move the ones that travel least first.', 'From Em to E only the index finger is added. From E to Am everything moves together. From Am to Em the index finger lifts and the other two move over by one string.'], hand('E'), ['Em', 'E', 'Am']),
      learn('Add a finger', 'Em becomes E when the index finger lands on string 3.', strum(HALVES, 'Em E Em E'), { boxes: ['Em', 'E'] }),
      learn('Around the three', 'Go slowly enough that you never have to stop.', strum(HALVES, 'Em Am E Am Em Am E Am'), { boxes: ['Em', 'Am', 'E'] }),
      time('Change every bar', 'Leave the old chord on the last beat if you need the time. Everybody does.', strum(FOUR, 'Em Am Em Am E Am E Am'), 72, { chords: 'Em Am Em Am E Am E Am' }),
      time('Change twice a bar', 'Two strums each, so the hand moves twice as often. Start at 60 percent. This is as fast as most songs ever ask for.', times(4, '[Am] [Am] [E] [E] | [Am] [Am] [Em] [Em]'), 66, { chords: times(4, 'Am:2 E:2 Am:2 Em:2'), speeds: [0.5, 0.6, 0.8, 1] }),
    ],
  },
  {
    id: 'c',
    name: 'The C chord',
    summary: 'A stretch that opens hundreds of songs.',
    steps: [
      tell('Three fingers, three frets', ['Ring finger on string 5, middle finger on string 4, index finger on string 2. It looks like a staircase.', 'Coming from Am, only the ring finger moves: from string 3 over to string 5.'], hand('C'), ['C', 'Am']),
      learn('Check every string', 'Strings 3 and 1 ring open between your fingers. Arch the fingers so they do not touch them.', '{C} s5 s4 s3 s2 | s1 s2 s3 s4 | s5 s3 s2 s1', { boxes: ['C'] }),
      learn('From Am to C', 'Keep index and middle finger down the whole time. Only the ring finger travels.', strum(HALVES, 'Am C Am C Am C'), { boxes: ['Am', 'C'] }),
      time('Am and C with the band', 'Am and C start at string 5. Only E, near the end, takes all six.', strum(FOUR, 'Am C Am C Am C E Am'), 76, { chords: 'Am C Am C Am C E Am' }),
    ],
  },
  {
    id: 'g',
    name: 'The G chord',
    summary: 'All six strings, from the lowest note up.',
    steps: [
      tell('Wide and full', ['The middle finger takes string 6, the index finger string 5, and the ring finger reaches across to string 1.', 'The three strings in the middle ring open. If the ring finger gets tired, shake the hand out. That is normal in the first weeks.'], hand('G'), ['G']),
      learn('Check every string', 'Listen for string 2 and string 1. They get muted most easily.', '{G} s6 s5 s4 s3 | s2 s1 s2 s3 | {} [G] [G] [G] [G]', { boxes: ['G'] }),
      learn('G to Em', 'This time hold Em with index and middle finger. The index finger stays where it is, on string 5, and the middle finger moves from string 6 to string 4.', strum(HALVES, 'G Em:index G Em:index G Em:index'), { boxes: ['G', 'Em:index'] }),
      learn('G to C', 'The ring finger leads: it jumps from string 1 to string 5. Middle and index finger follow to strings 4 and 2. This is the most useful change of all.', strum(HALVES, 'G C G C G C'), { boxes: ['G', 'C'] }),
      time('G, Em, C, G', 'Four bars that carry countless songs.', strum(FOUR, 'G Em:index C G G Em:index C G'), 72, { chords: 'G Em C G G Em C G' }),
    ],
  },
  {
    id: 'd',
    name: 'The D chord',
    summary: 'A small triangle on the thin strings.',
    steps: [
      tell('Four strings only', ['Index finger on string 3, middle finger on string 1, both at fret 2. The ring finger sits between them on string 2, one fret higher.', 'Strum from string 4. The two thick strings stay out.'], hand('D'), ['D']),
      learn('Check every string', 'String 1 is the one that needs care. Press right behind the wire.', '{D} s4 s3 s2 s1 | s2 s3 s4 s3 | {} [D] [D] [D] [D]', { boxes: ['D'] }),
      learn('G to D', 'The ring finger stays near string 1 and 2. The other two jump across.', strum(HALVES, 'G D G D G D'), { boxes: ['G', 'D'] }),
      learn('C to D', 'Lift the whole hand a little and set it down as one shape.', strum(HALVES, 'C D C D C D'), { boxes: ['C', 'D'] }),
      time('D joins the band', 'The arrows show where to begin: at string 6 for G, at string 5 for C, at string 4 for D.', strum(FOUR, 'G D C G G D C G'), 70, { chords: 'G D C G G D C G' }),
    ],
  },
  {
    id: 'four-chords',
    name: 'The four-chord road',
    summary: 'G, D, Em and C in a loop.',
    steps: [
      learn('Walk the loop', 'Half of all pop songs live on these four chords. Learn the round by heart.', strum(HALVES, 'G D Em C G D Em C'), { boxes: ['G', 'D', 'Em', 'C'] }),
      time('Four strums each', 'Look at the next chord name while you are still playing this one.', strum(FOUR, 'G D Em C G D Em C'), 76, { chords: 'G D Em C G D Em C' }),
      time('Same chords, new order', 'Start on Em and everything sounds more serious.', strum(FOUR, 'Em C G D Em C G D'), 80, { chords: 'Em C G D Em C G D' }),
    ],
  },
  {
    id: 'a-dm',
    name: 'A and Dm',
    summary: 'Two more chords, and the open family is nearly complete.',
    steps: [
      tell('Bright A, dark Dm', ['For A, three fingers squeeze into fret 2. Put them slightly diagonal so that all of them reach the wire.', 'Dm looks like D, but index and middle finger trade places: the index finger presses fret 1 of string 1, and the middle finger takes string 3.'], hand('A'), ['A', 'Dm']),
      learn('Build A', 'Strum from string 5.', '{A} s5 s4 s3 s2 | s1 s2 s3 s4 | {} [A] [A] [A] [A]', { boxes: ['A'] }),
      learn('Build Dm', 'Strum from string 4.', '{Dm} s4 s3 s2 s1 | s2 s3 s4 s3 | {} [Dm] [Dm] [Dm] [Dm]', { boxes: ['Dm'] }),
      time('D, A and G', 'Three bright chords.', strum(FOUR, 'D A G D D A G D'), 74, { chords: 'D A G D D A G D' }),
      time('Am, Dm and E', 'Three dark ones. This could be a scene in an old film.', strum(FOUR, 'Am Dm E Am Am Dm E Am'), 74, { chords: 'Am Dm E Am Am Dm E Am' }),
    ],
  },
  {
    id: 'grace',
    name: 'Amazing Grace',
    summary: 'A whole song in waltz time, with three chords.',
    steps: [
      learn('Count to three', 'This song has three beats in every bar. Strum on the first and let it ring.', strum('x-.', 'G C G D G'), { meter: 3, boxes: ['G', 'C', 'D'] }),
      time('One strum per bar', 'Sing along if you know it: “Amazing grace, how sweet the sound.” It starts just before the first strum.', strum('x-.', GRACE), 96, { meter: 3, chords: GRACE, speeds: GENTLE }),
      time('One, two, three', 'Now strum all three beats. Make the first one a little stronger.', strum('x x x', GRACE), 92, { meter: 3, chords: GRACE, speeds: GENTLE }),
    ],
  },
  {
    id: 'saints',
    name: 'Light the fire: When the Saints',
    summary: 'Your first strummed song from start to finish.',
    steps: [
      learn('One new chord: G7', 'G7 is G turned around: the index finger goes to fret 1 of string 1. It wants to move on to C.', strum(HALVES, 'G G7 C C G G7 C C'), { boxes: ['G', 'G7', 'C'] }),
      learn('The road map', 'Sixteen bars, one strum each. “Oh, when the saints go marching in.”', strum('x=', SAINTS), { boxes: ['G', 'D', 'G7', 'C'] }),
      time('When the Saints Go Marching In', 'Four strums in every bar. “Oh, when the” belongs to the count-in, on two, three and four. Start at 70 percent and speed up when it feels easy.', strum(FOUR, SAINTS), 112, { chords: SAINTS, speeds: GENTLE }),
    ],
  },
];

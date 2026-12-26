import type { Lesson } from './module1';
import { GENTLE, hand, learn, strum, tell, time, times } from './steps';

const EIGHTHS = 'x_ x^_ x_ x^_ x_ x^_ x_ x^_';
const D_DU = 'x x_ x^_ x x_ x^_';
const CAMPFIRE = 'x x_ x^_ r_ x^_ x_ x^_';
const SHUFFLE = 'xT x^t xT x^t xT x^t xT x^t';
const SIX = 'x- x x^ x x^';
const BLUES = 'E7 E7 E7 E7 A7 A7 E7 E7 B7 A7 E7 B7';
/** House of the Rising Sun, one chord per bar of 6/8. */
const RISING = 'Am C D F Am C E E Am C D F Am E Am E';

export const MODULE_3: Lesson[] = [
  {
    id: 'upstroke',
    name: 'Down and up',
    summary: 'Use the way back: upstrokes.',
    steps: [
      tell('Your arm is a pendulum', ['Until now you strummed down and moved back in silence. From now on the way back plays too.', 'On the way up, brush only the three or four thinnest strings. On the lane, orange arrows go down and white arrows go up.', 'Count “one and two and”. Down on the numbers, up on every “and”.'], hand('Em'), ['Em']),
      learn('Down, up', 'Slowly. Loose wrist, same small movement both ways. Say the count under the arrows as you play.', times(2, strum(EIGHTHS, 'Em')), { boxes: ['Em'], bpm: 40 }),
      time('Steady eighths', 'Eight strums in a bar, as even as a clock.', times(4, strum(EIGHTHS, 'Em')), 66, { chords: times(4, 'Em') }),
      time('Eighths with a change', 'The last “and” of the bar is your moment to move. It may ring open.', strum(EIGHTHS, 'Em Am Em Am'), 66, { chords: 'Em Am Em Am' }),
    ],
  },
  {
    id: 'd-du',
    name: 'Down, down-up',
    summary: 'The first pattern that sounds like a song.',
    steps: [
      learn('The pattern', 'Down on one. Down-up on two. The same again on three and four.', times(2, strum(D_DU, 'G')), { boxes: ['G'] }),
      time('Hold one chord', 'Your arm never stops. After the long strum it comes back up without touching the strings. That is when the small pick turns dark.', times(4, strum(D_DU, 'G')), 84, { chords: times(4, 'G') }),
      time('Around the four chords', 'Pattern and changes together.', strum(D_DU, 'G D Em C G D Em C'), 80, { chords: 'G D Em C G D Em C' }),
    ],
  },
  {
    id: 'campfire',
    name: 'The campfire pattern',
    summary: 'Down, down-up, up-down-up. The one everybody knows.',
    steps: [
      tell('A strum that is not there', ['The secret of this pattern is a gap. On beat three the arm goes down but misses the strings on purpose. The small pick on the lane does the same: it turns dark and passes.', 'Say it aloud: “down, down-up, (miss) up-down-up”.'], hand('C'), ['C']),
      learn('Find the gap', 'After the first upstroke comes another upstroke. In between, the arm swings down through the air. Press Listen once and watch the small pick on beat three.', times(2, strum(CAMPFIRE, 'C')), { boxes: ['C'] }),
      time('Keep it rolling', 'Slow is fine. When it clicks, it clicks for life.', times(4, strum(CAMPFIRE, 'C')), 84, { chords: times(4, 'C') }),
      time('Campfire chords', 'The same pattern through four chords.', strum(CAMPFIRE, 'G Em:index C D G Em:index C D'), 88, { chords: 'G Em C D G Em C D' }),
      time('A minor evening', 'And once more in a darker mood.', strum(CAMPFIRE, 'Am C G D Am C G D'), 92, { chords: 'Am C G D Am C G D' }),
    ],
  },
  {
    id: 'waltz',
    name: 'Bass and strum in three',
    summary: 'Pick one low string, then strum: a waltz.',
    steps: [
      tell('Boom, chick, chick', ['On beat one, pick only the lowest note of the chord. On two and three, brush lightly over the thin strings.', 'The lowest note is string 6 for G and Em, string 5 for C and Am, and string 4 for D.', 'On the lane, an arrow is a strum. A number on a string is one note to pick, at that fret.'], hand('G'), ['G', 'C', 'D']),
      learn('Boom, chick, chick', 'Hold the full chord, even while you pick a single string.', '{G} s6 [G] [G] | {C} s5 [C] [C] | {G} s6 [G] [G] | {D} s4 [D] [D]', { meter: 3, boxes: ['G', 'C', 'D'] }),
      time('Waltz time', 'Bass note firm, strums light. The arrows are short, because the thin strings are enough.', times(2, '{G} s6 [G] [G] | {G} s6 [G] [G] | {C} s5 [C] [C] | {G} s6 [G] [G] | {G} s6 [G] [G] | {Em:index} s6 [Em:index] [Em:index] | {D} s4 [D] [D] | {G} s6 [G] [G]'), 104, { meter: 3, speeds: GENTLE, chords: times(2, 'G G C G G Em D G') }),
    ],
  },
  {
    id: 'two-bass',
    name: 'Walking bass notes',
    summary: 'Two bass strings take turns: the sound of country and folk.',
    steps: [
      learn('Boom chick, boom chick', 'Every chord has a second good bass string. For G it is string 4, for C string 4, for D string 5.', '{G} s6 [G] s4 [G] | {C} s5 [C] s4 [C] | {D} s4 [D] 5/0 [D] | {G} s6 [G] s4 [G]', { boxes: ['G', 'C', 'D'] }),
      time('On the road', 'Let the bass sing out and keep the strums short.', times(2, '{G} s6 [G] s4 [G] | {G} s6 [G] s4 [G] | {C} s5 [C] s4 [C] | {G} s6 [G] s4 [G] | {D} s4 [D] 5/0 [D] | {C} s5 [C] s4 [C] | {G} s6 [G] s4 [G] | {D} s4 [D] 5/0 [D]'), 96, { chords: times(2, 'G G C G D C G D') }),
      time('Walk between chords', 'Three single notes carry you from G to C, and three more bring you back.', times(2, '{G} s6 [G] s4 [G] | {G} s6 [G] {} 5/0 5/2(1) | {C} s5 [C] s4 [C] | {C} s5 [C] {} 5/2(1) 5/0'), 88, { chords: times(2, 'G G C C') }),
    ],
  },
  {
    id: 'sevenths',
    name: 'Seventh chords and the shuffle',
    summary: 'Add one note and it turns into blues.',
    steps: [
      tell('Chords that lean forward', ['A seventh chord has one extra note that wants to move on. E7 is E with one finger lifted. A7 is A with string 3 left open.', 'B7 needs four fingers. It is the hardest open chord, and it is worth it.'], hand('B7'), ['E7', 'A7', 'B7']),
      learn('E7 and A7', 'You already know both. E7 lifts the ring finger from E, and A7 leaves string 3 open.', strum('x- x-', 'E7 A7 E7 A7'), { boxes: ['E7', 'A7'] }),
      learn('Meet B7', 'The middle finger on string 5 leads. It stays put when you go to E7.', '{B7} s5 s4 s3 s2 | s1 s2 s3 s4 | {} [B7]- [E7]- | [B7]- [E7]-', { boxes: ['B7', 'E7'] }),
      time('The shuffle', ['Long, short, long, short. Each beat is split in three and the middle part is left out. It should limp a little.', 'Count “one and a, two and a”. Down on the number, up on the “a”, nothing on the “and”.'], times(4, strum(SHUFFLE, 'E7')), 76, { chords: times(4, 'E7') }),
    ],
  },
  {
    id: 'blues',
    name: 'Twelve-bar blues',
    summary: 'The form behind a hundred years of music.',
    steps: [
      learn('Learn the map', 'Twelve bars, three chords, always in this order. Strum each once and say the bar numbers aloud.', strum('x=', BLUES), { boxes: ['E7', 'A7', 'B7'] }),
      time('Four on the floor', 'Plain downstrokes first.', strum('x x x x', BLUES), 96, { chords: BLUES }),
      time('Blues in E', 'Now with the shuffle. Tap your foot.', strum(SHUFFLE, BLUES), 84, { chords: BLUES }),
    ],
  },
  {
    id: 'capo',
    name: 'The capo',
    summary: 'Same shapes, higher key.',
    steps: [
      tell('A finger that never gets tired', ['A capo clamps all strings at one fret. Every shape you know then sounds higher, so you can match any singer without learning new chords.', 'Put it right behind the metal wire. Then check the tuning: a capo can pull strings a little sharp.', 'No capo at hand? Skip this lesson. Nothing later in the course depends on it.'], { focus: 'frets', labels: ['frets', 'nut'], fret: 2 }),
      learn('Capo on fret 2', 'Play the G shape. It now sounds like A. The names on the lane are always the shapes you hold.', strum('x- x-', 'G C G D'), { capo: 2, boxes: ['G', 'C', 'D'] }),
      time('Four chords, new color', 'The campfire pattern again. The band has moved up as well.', strum(CAMPFIRE, 'G D Em C G D Em C'), 90, { capo: 2, chords: 'G D Em C G D Em C' }),
    ],
  },
  {
    id: 'rising-strum',
    name: 'Light the fire: House of the Rising Sun',
    summary: 'A folk classic in rolling six.',
    steps: [
      tell('A small F', ['This song needs one chord that everybody respects: F. Start with the small version on four strings. The index finger lies flat across strings 1 and 2.', 'Roll that finger slightly onto its outer edge, and press close to the wire.'], hand('F'), ['F', 'Am', 'C']),
      learn('F and its neighbors', 'From C to F the hand hardly moves. From Am neither.', strum('x- x-', 'C F Am F C F'), { boxes: ['C', 'F', 'Am'] }),
      learn('The road map', 'One strum per bar. Six quick beats in each.', strum('x= r-', RISING), { meter: 6, bpm: 150, boxes: ['Am', 'C', 'D', 'F', 'E'] }),
      time('Six on one chord', 'Count “one two three four five six”. Down on one, let two pass, then down, up, down, up.', times(4, strum(SIX, 'Am')), 150, { meter: 6, chords: times(4, 'Am') }),
      time('House of the Rising Sun', 'The same six with all the chords. Start at 70 percent.', strum(SIX, RISING), 192, { meter: 6, chords: RISING, speeds: GENTLE }),
    ],
  },
];

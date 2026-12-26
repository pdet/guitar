import type { ChartNote } from '../course/chart';
import { STRING_NAME, STRING_NUMBERS, type StringNo } from '../music';
import { h } from './dom';
import { stretches } from './hands';
import './strumlane.css';

export interface StrumLane {
  /** Root element, class "lane". Fills the width and height its container gives it. */
  readonly element: HTMLElement;
  /** Draw one frame. `dt` seconds since the last, `beat` the place in the chart (negative during the count-in). */
  update(dt: number, beat: number): void;
  /** `strength` from 0 to 1. */
  hit(id: number, strength: number): void;
  miss(id: number): void;
  /** Stop observers. The element is removed by whoever put it in the page. */
  destroy(): void;
}

interface Pulse {
  beat: number;
  strong: boolean;
}

/** A beat, or a part of one, with what is counted there. */
interface Tick {
  beat: number;
  kind: 'bar' | 'beat' | 'part';
  text: string;
  played: boolean;
}

/** One look of a stroke in its three states, drawn once and then only copied. */
interface Stamp {
  ready: HTMLCanvasElement;
  lit: HTMLCanvasElement;
  missed: HTMLCanvasElement;
  top: number;
  width: number;
  height: number;
}

type Paint = string | CanvasGradient;
/** Draws a stroke in one colour, `grow` pixels fatter all around. */
type Trace = (g: CanvasRenderingContext2D, grow: number, color: Paint) => void;

interface Mark {
  beat: number;
  strings: StringNo[];
  up: boolean;
  /** Fret numbers of plucked strings. A strum has none. */
  frets?: number[];
  state: 'ready' | 'lit' | 'missed';
  /** When it was heard, on the clock of the lane. */
  at: number;
}

const CREAM = '#f6ead0';
const CREAM_DIM = '#d9c5a0';
const EMBER = '#ffb04a';
const EMBER_HOT = '#ff8f3f';
const BAD = '#ff9184';
const HOLLOW = '#33262a';
const NIGHT = '#08151b';
const BOARD = '#38210f';
const FONT = '"National Park Variable", "Trebuchet MS", sans-serif';

/** Left column with the string names. */
const EDGE = 30;
/** From the middle of the strings to where the hand turns, in gaps between strings. */
const SWING = 3.25;
const PARTS: Record<number, string[]> = { 1: [''], 2: ['', '&'], 3: ['', '&', 'a'], 4: ['', 'e', '&', 'a'] };

const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
const isStrum = (n: ChartNote) => n.shape !== undefined && n.together === undefined;

/** More than a third of the notes are strums. Such a piece is shown on the lane, everything else on the neck. */
export const isStrummed = (notes: readonly ChartNote[]) => notes.filter(isStrum).length > notes.length / 3;

/** The strings a stroke catches, thickest first. On the way up, and between bass notes, only the thin ones. */
export function reach(note: ChartNote): StringNo[] {
  const all = (note.shape ?? [note]).map((p) => p.string).sort((a, b) => b - a);
  const thin = all.filter((n) => n <= 4);
  return isStrum(note) && (note.up || note.light) && thin.length > 1 ? thin : all;
}

/** The smallest of many, but not a lone slip of the beat tracker. */
const smallest = (values: number[], otherwise: number) => (values.length ? values.sort((a, b) => a - b)[Math.floor(values.length * 0.02)]! : otherwise);

/** Index of the last entry at or before `beat`, -1 if there is none. */
function lastBefore(list: readonly { beat: number }[], beat: number) {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (list[mid]!.beat <= beat) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

/**
 * The strumming hand. It swings down and up without a stop, crosses the middle of the strings exactly
 * on every stroke, and passes them silently wherever the pattern has a gap.
 */
export function swingingHand(chart: readonly ChartNote[], pulses: readonly Pulse[] = [], meter = 4) {
  /** Counts one for every beat of the recording, however long it lasts. The clicks before it are even. */
  const counted = (beat: number) => {
    const i = clamp(lastBefore(pulses, beat), 0, pulses.length - 2);
    const from = pulses[i]?.beat ?? 0;
    const length = (pulses[i + 1]?.beat ?? from + 1) - from;
    return i + (beat - from) / (beat < from ? 1 : length);
  };
  const notes = chart.map((n) => ({ ...n, beat: counted(n.beat) }));
  const gaps: number[] = [];
  let turns = false;
  notes.forEach((n, i) => {
    const next = notes[i + 1];
    if (!next || !isStrum(n) || !isStrum(next)) return;
    const back = !n.up !== !next.up;
    turns ||= back;
    gaps.push((next.beat - n.beat) * (back ? 2 : 1));
  });
  // A shuffle limps, but still swings once per beat. Six quick beats are three swings, also with one strum per bar.
  const shortest = smallest(gaps, 1);
  const swing = shortest < 0.58 ? 0.5 : shortest < 1.4 || !(turns || meter === 6) ? 1 : 2;

  /** Every time the hand passes the strings, by turns down and up. */
  const passes: { beat: number; middle: number; touch: number }[] = [];
  // A single string is met where it lies, and the hand comes back over it before the next stroke.
  const middleOf = (n?: ChartNote) => (!n || isStrum(n) ? 0 : (3.5 - n.string) / SWING);
  const silent = (from: number, to: number, steps: number, n?: ChartNote) => {
    for (let k = 1; k < steps; k++) passes.push({ beat: from + ((to - from) * k) / steps, middle: k === 1 ? middleOf(n) : 0, touch: 0 });
  };
  const first = notes[0]?.beat ?? 0;
  const last = notes.at(-1)?.beat ?? 0;
  // It already swings through the count-in and an intro, and goes on to the end of the recording.
  const halves = (beats: number) => 2 * Math.ceil((Math.max(0, beats) + 12) / swing);
  const before = halves(first);
  silent(first - (before * swing) / 2, first, before);
  // That gives the first stroke an odd number, so all odd ones go its way.
  const oddDown = !notes[0]?.up;
  notes.forEach((n, i) => {
    const before = notes[i - 1];
    if (before) {
      const swings = (n.beat - before.beat) / swing;
      const same = !before.up === !n.up;
      silent(before.beat, n.beat, same ? 2 * Math.max(1, Math.round(swings)) : 1 + 2 * Math.max(0, Math.round(swings - 0.5)), before);
    }
    passes.push({ beat: n.beat, middle: middleOf(n), touch: 1 });
  });
  const after = halves(pulses.length - last);
  silent(last, last + (after * swing) / 2, after);

  const hand = {
    /** Beats for one swing down and up again. */
    swing,
    /** -1 above the strings, 0 in their middle, 1 below them. */
    y: -1,
    /** 1 while it plays, 0 while it passes in silence. */
    touch: 0,
    /** Where the tip of the pick points: 1 down, -1 up, 0 sideways as it turns over. */
    tip: 1,
    moveTo(at: number) {
      const beat = counted(at);
      const i = clamp(lastBefore(passes, beat), 0, passes.length - 2);
      const from = passes[i]!;
      const to = passes[i + 1]!;
      const u = clamp((beat - from.beat) / (to.beat - from.beat), 0, 1);
      const ease = u * u * (3 - 2 * u);
      const middle = from.middle * (1 - ease) + to.middle * ease;
      const down = (i % 2 === 1) === oddDown;
      // Past a single string it turns at once, or it would seem to strum.
      const turn = !down ? -1 : from.middle && to.middle ? Math.min(1, from.middle + 0.4) : 1;
      hand.y = middle + (turn - middle) * Math.sin(Math.PI * u);
      hand.tip = clamp((down ? 2 : -2) * Math.cos(Math.PI * u), -1, 1);
      hand.touch = from.touch * (1 - ease) + to.touch * ease;
    },
  };
  return hand;
}

/** Beats and their parts from the first bar to the end, at the subdivision the strokes need. */
export function countOf(notes: readonly ChartNote[], end: number, meter: number, pulses?: Pulse[]): Tick[] {
  const beats: Pulse[] = pulses?.length ? [...pulses] : Array.from({ length: Math.max(1, Math.ceil(end - 0.01)) }, (_, i) => ({ beat: i, strong: i % meter === 0 }));
  // The last beat is as long as the one before it.
  const lengthOf = (i: number): number => (beats[i + 1] ? beats[i + 1]!.beat - beats[i]!.beat : i ? lengthOf(i - 1) : 1);
  const places = notes.map((n) => {
    const i = Math.max(0, lastBefore(beats, n.beat + 0.02));
    return { i, part: (n.beat - beats[i]!.beat) / lengthOf(i) };
  });
  const fits = (parts: number) => places.filter((p) => Math.abs(p.part - Math.round(p.part * parts) / parts) < 0.045).length >= places.length * 0.95;
  const parts = [1, 2, 3, 4].find(fits) ?? 4;
  const played = new Set(places.map((p) => p.i * parts + Math.round(p.part * parts)));
  let count = 0;
  return beats.flatMap((b, i) => {
    count = b.strong ? 1 : count + 1;
    return PARTS[parts]!.map((text, k): Tick => ({
      beat: b.beat + (lengthOf(i) * k) / parts,
      kind: k ? 'part' : b.strong ? 'bar' : 'beat',
      text: text || String(count),
      played: played.has(i * parts + k),
    }));
  });
}

export function strumLane(notes: readonly ChartNote[], options: { meter: number; pulses?: Pulse[]; waits?: boolean }): StrumLane {
  const { meter, pulses, waits } = options;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = h('canvas');
  const element = h('div', { class: 'lane', 'aria-hidden': 'true' }, canvas);
  const c = canvas.getContext('2d')!;

  const lastNote = notes.at(-1);
  const end = lastNote ? lastNote.beat + lastNote.beats : meter;
  const ticks = countOf(notes, end, meter, pulses);
  const parts = Math.max(1, ticks.findIndex((t, i) => i > 0 && t.kind !== 'part'));
  const spans = stretches(notes);
  const hand = swingingHand(notes, pulses, meter);
  const steps = notes.slice(1).map((n, i) => ({ beats: n.beat - notes[i]!.beat, turns: !n.up !== !notes[i]!.up }));
  const closest = Math.max(0.1, smallest(steps.map((s) => s.beats), 1));
  /** The heads of a down and an up lie at opposite ends, so only strokes of one direction get in each other's way. */
  const closestAlike = smallest(steps.filter((s) => !s.turns).map((s) => s.beats), 1);
  const marks = notes.map(
    (n): Mark => ({ beat: n.beat, strings: reach(n), up: isStrum(n) && n.up === true, ...(isStrum(n) ? {} : { frets: (n.shape ?? [n]).map((p) => p.fret) }), state: 'ready', at: -1 }),
  );

  let ratio = 0;
  let width = 0;
  let height = 0;
  let now = 0;
  /** Pixels per beat. */
  let pace = 0;
  let gap = 0;
  let top = 0;
  let bottom = 0;
  let head = 0;
  let lead = 0;
  let nameSize = 0;
  let countSize = 0;
  let glow = 0;
  let light: CanvasGradient;
  let dusk: CanvasGradient;
  let stamps: Stamp[] = [];
  let names: { size: number; width: number }[] = [];
  let pick: HTMLCanvasElement;
  let ghost: HTMLCanvasElement;
  let place = -1;
  let time = 0;
  /** Where the pick is drawn, and where its tip points. */
  let pickAt = -1;
  let pickTip = 1;
  /** How strongly each string still shivers, thickest first. */
  const shiver = [0, 0, 0, 0, 0, 0];

  const stringY = (n: StringNo) => top + (6 - n) * gap;
  /** To whole pixels of the screen, so that edges are crisp. */
  const whole = (x: number) => Math.round(x * ratio) / ratio;
  const font = (weight: number, size: number) => `${weight} ${size}px ${FONT}`;

  function layout() {
    width = element.clientWidth;
    height = element.clientHeight;
    ratio = devicePixelRatio || 1;
    if (!width || !height) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);

    nameSize = clamp(height * 0.17, 27, 46);
    countSize = clamp(height * 0.068, 13, 18);
    const above = nameSize + 12;
    const below = countSize + 17;
    gap = whole((height - above - below) / 6.7);
    top = whole(above + gap * 0.9);
    bottom = top + gap * 5;

    // A miss is only known half a second later. On a phone the stroke must still be there then.
    now = Math.round(Math.max(width * 0.22, Math.min(150, width * 0.36)));
    const ahead = width - now;
    // Two bars ahead, unless strokes would touch or crawl past; never fewer than four beats and a bit.
    pace = Math.min(clamp(ahead / (2 * meter), Math.max(48, 32 / closest), 170), ahead / 4.3);
    head = clamp(Math.min(gap * 1.45, closest * pace * 0.85, closestAlike * pace * 0.7), 11, 46);
    // Bar lines and chord changes stand just before their first stroke, as in written music.
    lead = Math.min(head / 2 + 9, (closest * pace) / 2);

    glow = clamp(width * 0.05, 34, 64);
    light = c.createLinearGradient(now - glow, 0, now + glow, 0);
    light.addColorStop(0, 'rgb(255 206 140 / 0)');
    light.addColorStop(0.5, 'rgb(255 206 140 / 0.17)');
    light.addColorStop(1, 'rgb(255 206 140 / 0)');

    dusk = c.createLinearGradient(0, 0, now, 0);
    dusk.addColorStop(0.3, 'rgb(8 21 27 / 0.5)');
    dusk.addColorStop(1, 'rgb(8 21 27 / 0)');

    const made = new Map<string, Stamp>();
    stamps = marks.map((m) => {
      const key = `${m.up}:${m.strings}:${m.frets}`;
      if (!made.has(key)) made.set(key, m.frets ? pills(m.strings, m.frets) : arrow(m.strings, m.up));
      return made.get(key)!;
    });
    names = spans.map((s, i) => {
      c.font = font(800, nameSize);
      const full = c.measureText(s.chord).width;
      const room = ((spans[i + 1]?.beat ?? Infinity) - s.beat) * pace - 10;
      const size = nameSize * clamp(room / full, 0.4, 1);
      return { size, width: (full * size) / nameSize };
    });
    pick = drawPick(true);
    ghost = drawPick(false);
  }

  /** A small canvas in screen pixels, with (0, 0) in the middle of its top edge. */
  function sheet(w: number, high: number, draw: (g: CanvasRenderingContext2D) => void) {
    const el = document.createElement('canvas');
    el.width = Math.ceil(w * ratio);
    el.height = Math.ceil(high * ratio);
    const g = el.getContext('2d')!;
    g.scale(ratio, ratio);
    g.translate(w / 2, 0);
    g.lineJoin = g.lineCap = 'round';
    draw(g);
    return el;
  }

  /** To come: solid with a dark rim. Heard: firelight and a bright rim. Missed: burnt out, with a red rim. */
  function stamp(y: number, w: number, high: number, trace: Trace, ready: Paint, lit: Paint): Stamp {
    const look = (rim: string, face: Paint, glow = 0) =>
      sheet(w, high, (g) => {
        g.shadowColor = EMBER_HOT;
        g.shadowBlur = glow * ratio;
        trace(g, 2.5, rim);
        g.shadowBlur = 0;
        trace(g, 0, face);
      });
    return { top: y, width: w, height: high, ready: look('rgb(8 21 27 / 0.75)', ready), lit: look('#fffaf0', lit, 13), missed: look(BAD, HOLLOW) };
  }

  /** Down: a heavy solid arrow in ember. Up: a lighter open one in cream. */
  function arrow(strings: StringNo[], up: boolean): Stamp {
    const margin = 16;
    // Not halfway to the next string, or one could take it for a part of the stroke.
    const first = whole(stringY(strings[0]!) - gap * 0.36);
    const last = whole(stringY(strings.at(-1)!) + gap * 0.36);
    const w = whole(head) + margin * 2;
    const high = last - first + margin * 2;
    const tail = up ? high - margin : margin;
    const tip = up ? margin : high - margin;
    const s = up ? -1 : 1;

    // Thin where the hand sets in, broad where it lands.
    const trace: Trace = (g, grow, color) => {
      const r = head * (up ? 0.05 : 0.07);
      const start = head * (up ? 0.09 : 0.13) - r;
      const neckWidth = head * (up ? 0.13 : 0.23) - r;
      const line = head * 0.25;
      const neck = up ? tip + line * 0.7 : tip - head * 0.8;
      g.strokeStyle = g.fillStyle = color;
      g.lineWidth = (r + grow) * 2;
      g.beginPath();
      g.moveTo(-start, tail + s * r);
      g.lineTo(-neckWidth, neck);
      if (!up) {
        g.lineTo(-head / 2 + r, neck);
        g.lineTo(0, tip - r);
        g.lineTo(head / 2 - r, neck);
      }
      g.lineTo(neckWidth, neck);
      g.lineTo(start, tail + s * r);
      g.closePath();
      g.fill();
      g.stroke();
      if (!up) return;
      const wing = (head - line) / 2;
      g.lineWidth = line + grow * 2;
      g.beginPath();
      g.moveTo(-wing, neck + wing * 0.95);
      g.lineTo(0, neck);
      g.lineTo(wing, neck + wing * 0.95);
      g.stroke();
    };
    const shade = (from: string, to: string) => {
      const paint = c.createLinearGradient(0, tail, 0, tip);
      paint.addColorStop(0, from);
      paint.addColorStop(0.75, to);
      return paint;
    };
    return stamp(first - margin, w, high, trace, up ? shade('#cdbd9b', CREAM) : shade(EMBER_HOT, EMBER), shade('#ffc768', '#ffedc0'));
  }

  /** Plucked strings: a pill on each with its fret, tied together if there are several. */
  function pills(strings: StringNo[], frets: number[]): Stamp {
    const margin = 14;
    const tall = whole(Math.max(gap * 0.98, 17));
    const wide = whole(Math.min(Math.max(tall * 1.12, head * 0.8), Math.max(17, closest * pace * 0.95)));
    const w = wide + margin * 2;
    const first = whole(stringY(strings[0]!) - tall / 2) - margin;
    const high = whole(stringY(strings.at(-1)!) + tall / 2) + margin - first;
    const trace: Trace = (g, grow, color) => {
      g.fillStyle = color;
      g.beginPath();
      if (strings.length > 1) g.rect(-1.5 - grow, margin + tall / 2, 3 + grow * 2, high - margin * 2 - tall);
      for (const n of strings) g.roundRect(-wide / 2 - grow, stringY(n) - first - tall / 2 - grow, wide + grow * 2, tall + grow * 2, tall * 0.36 + grow);
      g.fill();
      if (grow) return;
      g.fillStyle = color === HOLLOW ? BAD : '#2b1606';
      g.font = font(800, Math.min(tall * 0.8, wide / (Math.max(...frets) > 9 ? 1.5 : 1)));
      g.textAlign = 'center';
      strings.forEach((n, i) => g.fillText(String(frets[i]), 0, stringY(n) - first + tall * 0.28));
    };
    return stamp(first, w, high, trace, EMBER, '#fff0c8');
  }

  /** The guitar pick. It goes dark while the hand passes in silence. */
  function drawPick(full: boolean) {
    const size = clamp(gap * 1.05, 18, 28);
    return sheet(size + 10, size * 1.12 + 10, (g) => {
      g.translate(0, 5);
      const half = size / 2;
      const high = size * 1.12;
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(half * 0.75, 0, half, high * 0.1, half, high * 0.28);
      g.bezierCurveTo(half, high * 0.55, half * 0.42, high, 0, high);
      g.bezierCurveTo(-half * 0.42, high, -half, high * 0.55, -half, high * 0.28);
      g.bezierCurveTo(-half, high * 0.1, -half * 0.75, 0, 0, 0);
      g.lineWidth = 6;
      g.strokeStyle = NIGHT;
      g.stroke();
      g.fillStyle = full ? '#c2481c' : '#14262c';
      g.fill();
      g.lineWidth = 2.5;
      g.strokeStyle = CREAM;
      g.stroke();
    });
  }

  function drawStrings() {
    STRING_NUMBERS.forEach((n, i) => {
      const y = stringY(n);
      const amount = shiver[i]!;
      c.lineWidth = (0.7 + n * 0.45) * clamp(gap / 24, 0.75, 1.2);
      c.strokeStyle = CREAM;
      c.globalAlpha = 0.42 + 0.4 * amount;
      c.beginPath();
      c.moveTo(EDGE, y);
      if (amount > 0.03 && !calm) {
        // Widest at the hand, still again a little further on.
        const wide = 150;
        const push = amount * gap * 0.14 * Math.sin(time * (70 + n * 4) + n);
        for (let x = Math.max(EDGE, now - wide); x <= now + wide; x += 6) {
          const far = (x - now) / wide;
          c.lineTo(x, y + push * (1 - far * far) ** 2 * Math.cos(far * 9));
        }
      }
      c.lineTo(width, y);
      c.stroke();
    });
    c.globalAlpha = 1;
  }

  function draw(still: boolean) {
    if (!width || !height) return;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, width, height);
    const at = (beat: number) => now + (beat - place) * pace;
    const fromBeat = place - (now + 60) / pace;
    const toBeat = place + (width - now + 60) / pace;
    const fieldTop = top - gap * 0.9;
    const fieldBottom = bottom + gap * 0.8;

    // The boards of the chords.
    const firstSpan = Math.max(0, lastBefore(spans, fromBeat));
    for (let i = firstSpan; i < spans.length && spans[i]!.beat < toBeat; i++) {
      const x = at(spans[i]!.beat) - lead;
      const next = spans[i + 1];
      const x1 = next ? at(next.beat) - lead : at(end) - lead / 2;
      c.fillStyle = i % 2 ? 'rgb(120 178 168 / 0.13)' : 'rgb(255 160 80 / 0.17)';
      c.fillRect(x, 0, x1 - x, height);
    }

    // What is over lies in the dark, now in the light of the fire.
    c.fillStyle = dusk;
    c.fillRect(0, 0, now, height);
    c.fillStyle = light;
    c.fillRect(now - glow, 0, glow * 2, height);
    drawStrings();
    c.fillStyle = CREAM;
    c.fillRect(now - 1.25, fieldTop, 2.5, fieldBottom - fieldTop);
    // The hand lies under all that has to be read.
    drawHand();

    // Bars, beats and the count, which lights up at the line and fades behind it.
    c.textAlign = 'center';
    const countY = height - countSize * 0.55;
    // A little early, but where counts are close not so early that it fades before it is there.
    const early = Math.min(8, (0.27 * pace) / parts);
    for (let i = Math.max(0, lastBefore(ticks, fromBeat)); i < ticks.length && ticks[i]!.beat < toBeat; i++) {
      const t = ticks[i]!;
      const x = at(t.beat);
      if (t.kind !== 'part') {
        c.fillStyle = 'rgb(246 234 208 / 0.13)';
        c.fillRect(x - 0.5, fieldTop, 1, fieldBottom - fieldTop);
        if (t.kind === 'bar') {
          c.fillStyle = 'rgb(246 234 208 / 0.45)';
          c.fillRect(x - lead - 0.75, fieldTop, 1.5, height - fieldTop);
        }
      }
      const seen = clamp((x - 14) / 40, 0, 1);
      // A letter first drawn at alpha 0 stays invisible in newer WebKit, also where it is drawn in full.
      if (!seen || (t.kind === 'part' && pace / parts < countSize * 0.75)) continue;
      c.font = t.kind === 'part' ? font(600, countSize * 0.94) : font(800, countSize);
      c.fillStyle = t.kind === 'part' ? CREAM_DIM : CREAM;
      c.globalAlpha = seen * (t.played ? 1 : t.kind === 'part' ? 0.7 : 0.58);
      c.fillText(t.text, x, countY);
      if (x <= now + early) {
        c.fillStyle = EMBER;
        c.globalAlpha = seen * clamp(1.5 - (1.8 * (now + early - x) * parts) / pace, 0, 1);
        c.fillText(t.text, x, countY);
      }
      c.globalAlpha = 1;
    }
    if (end < toBeat) {
      const x = at(end) - lead / 2;
      c.fillStyle = 'rgb(246 234 208 / 0.45)';
      c.fillRect(x - 6, fieldTop, 1.5, fieldBottom - fieldTop);
      c.fillRect(x - 1, fieldTop, 4, fieldBottom - fieldTop);
    }

    for (let i = Math.max(0, lastBefore(marks, fromBeat)); i < marks.length && marks[i]!.beat < toBeat; i++) {
      const m = marks[i]!;
      const s = stamps[i]!;
      let x = at(m.beat) - s.width / 2;
      if (still) x = whole(x);
      const shown = clamp((x + s.width / 2 - EDGE + 10) / 40, 0, 1);
      if (!shown) continue;
      c.globalAlpha = shown;
      c.drawImage(s[m.state], x, s.top, s.width, s.height);
      // Just heard, it glows twice as strong.
      const flash = calm ? 0 : 1 - (time - m.at) / 0.45;
      if (flash <= 0) continue;
      c.globalAlpha = shown * flash;
      c.drawImage(s.lit, x, s.top, s.width, s.height);
    }
    c.globalAlpha = 1;

    // Chord names. The one in force stands at the line, bright, until the next one squeezes it and pushes it out.
    c.textAlign = 'left';
    c.fillStyle = CREAM;
    let over = Infinity;
    let room = Infinity;
    for (let i = lastBefore(spans, toBeat); i >= firstSpan; i--) {
      const edge = at(spans[i]!.beat) - lead;
      const { size, width: full } = names[i]!;
      const fit = clamp((room - 12) / full, Math.max(0.6, (0.4 * nameSize) / size), 1);
      const x = Math.min(Math.max(edge + 8, now), room - full * fit - 6);
      c.globalAlpha = over < now ? 0.35 * clamp((over - 20) / 60, 0, 1) : edge < now || !i ? 1 : 0.6;
      c.font = font(800, size * fit);
      c.fillText(spans[i]!.chord, x, nameSize * 0.86 + 6);
      over = edge;
      room = Math.min(edge, x);
    }
    c.globalAlpha = 1;

    // The strings begin at the nut, and what was played slips under it.
    c.fillStyle = BOARD;
    c.beginPath();
    c.roundRect(-6, fieldTop + 2, EDGE + 2, fieldBottom - fieldTop - 4, 6);
    c.fill();
    c.fillStyle = CREAM_DIM;
    c.fillRect(EDGE - 5, fieldTop + 2, 4, fieldBottom - fieldTop - 4);
    c.textAlign = 'center';
    c.font = font(750, clamp(gap * 0.58, 11, 15));
    for (const n of STRING_NUMBERS) c.fillText(n === 1 ? 'e' : STRING_NAME[n], EDGE / 2 - 2, stringY(n) + clamp(gap * 0.2, 4, 5));
  }

  /** Where the music waits the hand waits too: right before the first string of the stroke, until it is heard. */
  function moveHand(dt: number) {
    hand.moveTo(place);
    let { y, tip } = hand;
    const due = waits ? marks[lastBefore(marks, place - 1e-6) + 1] : undefined;
    if (due?.state === 'ready' && due.beat - place < hand.swing / 4) {
      y = due.up ? 0.8 : Math.max(-0.95, (3.5 - due.strings[0]!) / SWING - 0.3);
      tip = due.up ? -1 : 1;
    }
    const soon = waits ? 1 - Math.exp(-dt * 30) : 1;
    pickAt += (y - pickAt) * soon;
    pickTip += (tip - pickTip) * soon;
  }

  /** The tip leads: down on the way down, up on the way up. */
  function drawHand() {
    const wide = pick.width / ratio;
    const high = pick.height / ratio;
    c.save();
    c.translate(now, (top + bottom) / 2 + pickAt * SWING * gap);
    c.rotate(((pickTip - 1) * Math.PI) / 2);
    c.drawImage(ghost, -wide / 2, -high / 2, wide, high);
    c.globalAlpha = hand.touch;
    c.drawImage(pick, -wide / 2, -high / 2, wide, high);
    c.restore();
  }

  const observer = new ResizeObserver(() => {
    layout();
    draw(true);
  });
  observer.observe(element);
  // The strokes are drawn ahead, and empty after the graphics chip has restarted.
  canvas.addEventListener('contextrestored', () => {
    layout();
    draw(true);
  });
  // Widths are measured again once the font is there.
  void document.fonts.ready.then(() => {
    layout();
    draw(true);
  });

  return {
    element,
    update(dt, beat) {
      if (ratio !== devicePixelRatio) layout();
      const still = beat === place;
      // Started over: what lies ahead has not been played yet.
      if (beat < place - 1) for (const m of marks) if (m.beat >= beat) m.state = 'ready';
      place = beat;
      time += dt;
      moveHand(dt);
      const fade = Math.exp(-dt * 6);
      for (let i = 0; i < 6; i++) shiver[i]! *= fade;
      draw(still);
    },
    hit(id, strength) {
      const m = marks[id];
      if (!m) return;
      Object.assign(m, { state: 'lit', at: time });
      for (const n of m.strings) shiver[6 - n] = 0.5 + 0.5 * strength;
    },
    miss(id) {
      const m = marks[id];
      if (m) m.state = 'missed';
    },
    destroy() {
      observer.disconnect();
    },
  };
}

import type { ChartNote } from '../course/chart';
import type { Press } from '../course/shapes';
import { STRING_COLOR, STRING_NAME, type StringNo } from '../music';
import { saved } from '../progress';
import { h, s } from './dom';

const W = 620;
const H = 150;
const LEFT = 64;
/** The longest reach in the course, from fret 7 to 11. At the nut the hand covers four: from fret 5 on it moves up. */
export const FRETS = 5;
const HOME = 4;
const FRET_W = [117, 111, 105, 99, 94];
const TOP = 16;
const GAP = 22;

const fretX = (n: number) => LEFT + FRET_W.slice(0, n).reduce((a, b) => a + b, 0);
const stringY = (n: StringNo) => TOP + (n - 1) * GAP;
/** Everything the hand presses: a whole chord stays down while single strings are picked. */
const handOf = (n: ChartNote): Press[] => (n.hold ? [...n.hold.filter((p) => !(n.shape ?? [n]).some((q) => q.string === p.string)), ...(n.shape ?? [n])] : (n.shape ?? [n]));
const isPlayed = (n: ChartNote, p: Press) => (n.shape ?? [n]).some((q) => q.string === p.string);

/** A few frets of the neck, drawn the way tab is: thinnest string on top. Moves up the neck when needed. */
export class NeckDiagram {
  readonly element: HTMLElement;
  private readonly now: SVGElement;
  private readonly soon: SVGElement;
  private readonly nut: SVGElement;
  private readonly dots: SVGElement;
  private readonly numbers: SVGElement;
  /** Frets below the visible part. */
  private base = 0;
  private readonly flip = saved.settings.lefty;

  constructor() {
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Guitar neck showing where to press' });
    const root = s('g', this.flip ? { transform: `translate(${W} 0) scale(-1 1)` } : {});
    this.nut = s('rect', { x: LEFT - 7, y: 4, width: 8, height: TOP * 2 + GAP * 5 - 8, rx: 2, class: 'neck-nut' });
    this.dots = s('g', {});
    this.numbers = s('g', {});
    root.append(s('rect', { x: LEFT, y: 4, width: W - LEFT, height: TOP * 2 + GAP * 5 - 8, rx: 3, class: 'neck-wood' }), this.nut, this.dots);
    for (let n = 1; n <= FRETS; n++) {
      root.append(s('line', { x1: fretX(n), x2: fretX(n), y1: 4, y2: TOP * 2 + GAP * 5 - 4, class: 'neck-fret' }));
    }
    for (const n of [1, 2, 3, 4, 5, 6] as StringNo[]) {
      root.append(s('line', { x1: LEFT - 6, x2: W, y1: stringY(n), y2: stringY(n), stroke: STRING_COLOR[n], 'stroke-width': 1.1 + n * 0.38, opacity: 0.75 }));
      root.append(text(LEFT - 42, stringY(n) + 5, STRING_NAME[n], 'neck-name', STRING_COLOR[n], this.flip));
    }
    this.soon = s('g', { class: 'neck-soon' });
    this.now = s('g', { class: 'neck-now' });
    root.append(this.numbers, this.soon, this.now);
    svg.append(root);
    this.element = h('div', { class: 'neck' }, svg as unknown as Node);
    this.moveTo(0, true);
  }

  show(now: ChartNote | undefined, soon: ChartNote | undefined) {
    if (now) this.moveTo(this.position(now));
    this.mark(this.now, now, true);
    const sameHand = soon && now && soon.midi === now.midi && soon.chord === now.chord && soon.string === now.string;
    this.mark(this.soon, soon && !sameHand && this.fits(soon) ? soon : undefined, false);
  }

  /** The lowest visible fret changes only when a finger would fall outside. */
  private position(note: ChartNote) {
    const frets = handOf(note).map((p) => p.fret).filter((f) => f > 0);
    if (!frets.length || this.fits(note)) return this.base;
    return Math.max(...frets) <= HOME ? 0 : Math.min(...frets) - 1;
  }

  private fits(note: ChartNote) {
    return handOf(note).every((p) => p.fret === 0 || (p.fret > this.base && p.fret <= this.base + (this.base ? FRETS : HOME)));
  }

  private moveTo(base: number, first = false) {
    if (base === this.base && !first) return;
    this.base = base;
    this.now.dataset.key = this.soon.dataset.key = '-';
    this.nut.setAttribute('opacity', base ? '0' : '1');
    this.numbers.replaceChildren();
    this.dots.replaceChildren();
    for (let n = 1; n <= FRETS; n++) {
      const fret = base + n;
      const x = (fretX(n - 1) + fretX(n)) / 2;
      this.numbers.append(text(x, H - 2, String(fret), 'neck-number', '', this.flip));
      if ([3, 5, 7, 9, 15].includes(fret)) this.dots.append(s('circle', { cx: x, cy: TOP + GAP * 2.5, r: 6, class: 'neck-dot' }));
      if (fret === 12) for (const y of [1.5, 3.5]) this.dots.append(s('circle', { cx: x, cy: TOP + GAP * y, r: 6, class: 'neck-dot' }));
    }
  }

  private mark(g: SVGElement, note: ChartNote | undefined, full: boolean) {
    const key = note ? handOf(note).map((p) => `${p.string}:${p.fret}${isPlayed(note, p) ? '!' : ''}`).join() : '';
    if (g.dataset.key === key) return;
    g.dataset.key = key;
    g.replaceChildren();
    if (!note) return;
    const presses = handOf(note);

    // One finger flat across several strings.
    for (const finger of [1, 2, 3, 4]) {
      const same = presses.filter((p) => p.finger === finger && p.fret > 0);
      if (same.length < 2) continue;
      const ys = same.map((p) => stringY(p.string));
      const x = fretX(same[0]!.fret - this.base) - 34;
      g.append(s('line', { x1: x, x2: x, y1: Math.min(...ys), y2: Math.max(...ys), stroke: '#f3e3bd', 'stroke-width': full ? 22 : 16, 'stroke-linecap': 'round', opacity: full ? 0.5 : 0.22 }));
    }
    const many = note.shape !== undefined || note.hold !== undefined;
    for (const p of presses) {
      // The rest of a held chord stays visible, but quieter.
      const held = !isPlayed(note, p);
      if (held && !full) continue;
      const color = STRING_COLOR[p.string];
      const y = stringY(p.string);
      if (p.fret === 0) {
        g.append(s('circle', { cx: LEFT - 20, cy: y, r: many ? 7 : 9, fill: 'none', stroke: color, 'stroke-width': many ? 3 : 4, opacity: held ? 0.35 : 1 }));
        if (full && !note.shape && !held) g.append(s('line', { x1: LEFT, x2: W, y1: y, y2: y, stroke: color, 'stroke-width': 5, opacity: 0.55 }));
        continue;
      }
      // A finger presses behind the wire. For a harmonic it touches the string right above it.
      const x = fretX(p.fret - this.base) - (note.technique === 'harmonic' ? 0 : 34);
      const r = (full ? 15 : 12) - (note.shape || held ? 4 : 0);
      g.append(s('circle', { cx: x, cy: y, r, fill: full && !held ? color : held ? '#4d2c1b' : 'none', stroke: color, 'stroke-width': 3, opacity: held ? 0.75 : 1 }));
      if (full && p.finger) g.append(text(x, y + (note.shape || held ? 5.5 : 6.5), String(p.finger), `neck-finger${note.shape || held ? ' small' : ''}${held ? ' held' : ''}`, '', this.flip));
    }
    // Strings that must stay silent.
    if (note.chord && full) {
      for (const n of [1, 2, 3, 4, 5, 6] as StringNo[]) {
        if (!presses.some((p) => p.string === n)) g.append(text(LEFT - 20, stringY(n) + 5, '×', 'neck-name', '#e9d9b6', this.flip));
      }
    }
  }
}

function text(x: number, y: number, value: string, cls: string, fill: string, flip: boolean) {
  const attrs: Record<string, string | number> = { class: cls, 'text-anchor': 'middle' };
  if (fill) attrs.fill = fill;
  // Mirrored necks still need readable letters.
  if (flip) attrs.transform = `translate(${x} ${y}) scale(-1 1)`;
  else Object.assign(attrs, { x, y });
  return s('text', attrs, value);
}

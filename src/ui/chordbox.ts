import { chordShape, type Press } from '../course/shapes';
import { STRING_COLOR, type StringNo } from '../music';
import { saved } from '../progress';
import { h, s } from './dom';

const GAP = 17;
const FRET = 22;
const LEFT = 22;
const TOP = 26;
const ROWS = 4;

/** The picture for a chord name such as "G" or "F:barre". */
export const chordBox = (name: string) => chordPicture(name.split(':')[0]!, chordShape(name));

/** The classic chord picture: the neck standing upright, thick strings on the left. */
export function chordPicture(title: string, shape: readonly Press[]): HTMLElement {
  const frets = shape.map((p) => p.fret).filter((f) => f > 0);
  const base = Math.max(...frets) <= ROWS ? 0 : Math.min(...frets) - 1;
  const x = (n: StringNo) => LEFT + (saved.settings.lefty ? n - 1 : 6 - n) * GAP;
  const y = (fret: number) => TOP + (fret - base - 0.5) * FRET;
  const svg = s('svg', { viewBox: `0 0 ${LEFT * 2 + GAP * 5} ${TOP + ROWS * FRET + 6}`, 'aria-hidden': 'true' });
  for (let f = 0; f <= ROWS; f++) svg.append(s('line', { x1: LEFT, x2: LEFT + 5 * GAP, y1: TOP + f * FRET, y2: TOP + f * FRET, class: f === 0 && !base ? 'box-nut' : 'box-line' }));
  if (base) svg.append(s('text', { x: 1, y: TOP + FRET * 0.7, class: 'box-fret' }, String(base + 1)));
  for (const n of [1, 2, 3, 4, 5, 6] as StringNo[]) {
    svg.append(s('line', { x1: x(n), x2: x(n), y1: TOP, y2: TOP + ROWS * FRET, stroke: STRING_COLOR[n], 'stroke-width': 1 + n * 0.25 }));
    const p = shape.find((q) => q.string === n);
    if (!p) svg.append(s('text', { x: x(n), y: TOP - 8, class: 'box-mark', 'text-anchor': 'middle' }, '×'));
    else if (!p.fret) svg.append(s('circle', { cx: x(n), cy: TOP - 12, r: 4.5, class: 'box-open' }));
  }
  for (const finger of [1, 2, 3, 4]) {
    const same = shape.filter((p) => p.finger === finger && p.fret > 0);
    if (same.length > 1) svg.append(s('line', { x1: x(same[0]!.string), x2: x(same.at(-1)!.string), y1: y(same[0]!.fret), y2: y(same[0]!.fret), class: 'box-barre' }));
  }
  for (const p of shape) {
    if (!p.fret) continue;
    svg.append(s('circle', { cx: x(p.string), cy: y(p.fret), r: 8, class: 'box-dot' }), s('text', { x: x(p.string), y: y(p.fret) + 4.5, class: 'box-finger', 'text-anchor': 'middle' }, String(p.finger)));
  }
  const words = shape.map((p) => `string ${p.string} ${p.fret ? `fret ${p.fret} finger ${p.finger}` : 'open'}`).join(', ');
  return h('figure', { class: 'box', role: 'img', 'aria-label': `${title}: ${words}` }, h('figcaption', {}, title), svg as unknown as Node);
}

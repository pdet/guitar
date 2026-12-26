import type { Strumming } from '../import/strumming';
import { h } from './dom';

const COUNT: Record<number, string[]> = { 1: [''], 2: ['', '&'], 4: ['', 'e', '&', 'a'] };
const NAME: Record<string, string> = { d: 'down', u: 'up', '.': 'no stroke' };
const ARROW: Record<string, string> = { d: '↓', u: '↑', '.': '·' };

/** One bar of strumming as a row of arrows over the count. With `toggle` every stroke is a button. */
export function strumRow(bar: Strumming, meter: number, toggle?: (slot: number) => void) {
  const slots = bar.length / meter;
  const cells = [...bar].map((c, k) => {
    const beat = Math.floor(k / slots);
    const part = COUNT[slots]?.[k % slots] ?? '';
    const inside = [h('b', {}, ARROW[c]!), h('small', {}, part || String(beat + 1))];
    const cls = `${c === '.' ? 'rest' : ''} ${k % slots ? '' : 'beat'}`;
    // The first stroke of the bar carries the new chord, so it stays.
    return toggle
      ? h('button', { type: 'button', class: cls, disabled: k === 0, 'aria-label': `Beat ${beat + 1}${part ? ` ${part}` : ''}: ${NAME[c]}`, on: { click: () => toggle(k) } }, ...inside)
      : h('span', { class: cls }, ...inside);
  });
  const element = h('div', { class: 'strums', role: toggle ? 'group' : 'img', 'aria-label': toggle ? 'Strumming, stroke by stroke' : `Strumming: ${[...bar].filter((c) => c !== '.').map((c) => NAME[c]).join(', ')}` }, ...cells);
  let lit = -1;
  return {
    element,
    /** Light the stroke at this point of the bar, in beats. */
    light(place: number) {
      const slot = Math.floor(place * slots + 0.12) % bar.length;
      if (slot === lit) return;
      cells[lit]?.classList.remove('lit');
      cells[slot]?.classList.add('lit');
      lit = slot;
    },
  };
}

import type { Strumming } from '../import/strumming';
import { h } from './dom';

const COUNT: Record<number, string[]> = { 1: [''], 2: ['', '&'], 4: ['', 'e', '&', 'a'] };
const NAME: Record<string, string> = { d: 'down', u: 'up', '.': 'no stroke' };
const ARROW: Record<string, string> = { d: '↓', u: '↑', '.': '·' };

/** One bar of strumming as a row of arrows over the count. Every stroke is a button that switches it. */
export function strumRow(bar: Strumming, meter: number, toggle: (slot: number) => void) {
  const slots = bar.length / meter;
  const cells = [...bar].map((c, k) => {
    const beat = Math.floor(k / slots);
    const part = COUNT[slots]?.[k % slots] ?? '';
    return h(
      'button',
      {
        type: 'button',
        class: `${c === '.' ? 'rest' : ''} ${k % slots ? '' : 'beat'}`,
        // The first stroke of the bar carries the new chord, so it stays.
        disabled: k === 0,
        'aria-label': `Beat ${beat + 1}${part ? ` ${part}` : ''}: ${NAME[c]}`,
        on: { click: () => toggle(k) },
      },
      h('b', {}, ARROW[c]!),
      h('small', {}, part || String(beat + 1)),
    );
  });
  return h('div', { class: 'strums', role: 'group', 'aria-label': 'Strumming, stroke by stroke' }, ...cells);
}

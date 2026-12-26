import type { ChartNote } from '../course/chart';
import type { Press } from '../course/shapes';
import { chordPicture } from './chordbox';
import { h } from './dom';

/** Beats after the last stroke of a chord when the picture turns to the next one. */
const PASSED = 0.1;

export interface Stretch {
  /** Its first stroke. */
  beat: number;
  /** Where the hand leaves for it: after the last stroke of the chord before, which may ring until a beat ahead. */
  from: number;
  chord: string;
  shape: Press[];
}

const fingers = (shape: Press[]) => shape.map((p) => `${p.string}/${p.fret}(${p.finger})`).join();

/** The chords the hand holds, one after the other. Single notes between strums belong to the chord around them. */
export function stretches(notes: readonly ChartNote[]): Stretch[] {
  const list: Stretch[] = [];
  for (const [i, n] of notes.entries()) {
    // A bass note opens its bar with the name of the chord that is held.
    const chord = n.chord ?? n.label;
    const shape = n.chord ? n.shape : n.hold;
    const last = list.at(-1);
    if (!chord || !shape || (chord === last?.chord && fingers(shape) === fingers(last.shape))) continue;
    list.push({ beat: n.beat, from: Math.min(n.beat, Math.max(n.beat - 1, (notes[i - 1]?.beat ?? 0) + PASSED)), chord, shape });
  }
  return list;
}

/** Which of them the next stroke needs. Before the music starts it is the first. */
export const stretchAt = (list: readonly Stretch[], beat: number) => Math.max(0, list.findLastIndex((s) => s.from <= beat));

/** The chord for the next stroke, large, and the next different one beside it. */
export function handPictures(notes: readonly ChartNote[]) {
  const list = stretches(notes);
  const now = h('div', { class: 'hand-now' });
  const next = h('div', { class: 'hand-next' });
  let at = -1;
  return {
    element: h('div', { class: 'hands' }, now, list.length > 1 ? next : null),
    /** Turns to the chord at this beat and tells at which beat it ends. */
    show(beat: number): number {
      const k = stretchAt(list, beat);
      const soon = list[k + 1];
      if (k !== at) {
        at = k;
        const held = list[k];
        now.replaceChildren(...(held ? [chordPicture(held.chord, held.shape)] : []));
        next.replaceChildren(...(soon ? [h('small', {}, 'Next'), chordPicture(soon.chord, soon.shape)] : []));
      }
      return soon?.beat ?? Infinity;
    },
  };
}

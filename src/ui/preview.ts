import type { ChartNote } from '../course/chart';
import type { Stage } from '../scene/stage';
import { h } from './dom';
import { isStrummed, strumLane, type StrumLane } from './strumlane';

/** The lane of the card on screen. Only one card is ever open, so one is enough. */
let lane: StrumLane | null = null;
let scene: (() => void) | null = null;

/** How much width a card takes from the scene: none in narrow windows, where it lies at the bottom, but a phone on its side has it on the left again. */
export const cardShift = (width: number) => (innerWidth > 860 ? width : innerHeight <= 500 && innerWidth >= 580 ? Math.min(width, innerWidth * 0.58) : 0);

/** Sets up what is seen beside a card, and does it again when the window turns. */
export function besideCard(set: () => void) {
  set();
  scene = set;
}

export const windowTurned = () => scene && besideCard(scene);

/** Beside the card in `ui` the first notes stand still, a beat away: strums on the lane, everything else on the neck. */
export function showPreview(ui: HTMLElement, stage: Stage, notes: readonly ChartNote[], options: { meter: number; pulses?: { beat: number; strong: boolean }[] }, cardWidth: number) {
  clearPreview(stage);
  if (isStrummed(notes)) {
    const strip = (lane = strumLane(notes, options));
    const box = h('div', { class: 'lane-beside' }, strip.element);
    ui.append(box);
    stage.setShot({ kind: 'camp', ground: () => box.getBoundingClientRect().top / innerHeight || 0.3 }, cardWidth, true);
    // Songs may begin with bars that have nothing to play.
    const beat = notes[0]!.beat - 1;
    strip.update(0, beat);
  } else {
    stage.highway.load(notes, options);
    stage.highway.show(true);
    stage.setShot({ kind: 'play' }, cardWidth);
  }
  stage.onFrame = () => -1;
}

export function clearPreview(stage: Stage) {
  scene = null;
  stage.highway.show(false);
  lane?.element.parentElement?.remove();
  lane?.destroy();
  lane = null;
}

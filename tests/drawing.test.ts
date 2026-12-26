import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { strumChart } from '../src/import/arrange';
import { strumLane } from '../src/ui/strumlane';

/** Where strokes are due on the strip of a phone, 390 pixels wide. */
const LINE = 140;

/** Writes down what is drawn on it. The colours in it tell one ready-made picture from another. */
class Canvas {
  width = 0;
  height = 0;
  clientWidth = 390;
  clientHeight = 253;
  colors = new Set<unknown>();
  images: { of: Canvas; x: number; y: number }[] = [];
  texts: { text: string; x: number; alpha: number; color: unknown }[] = [];
  setAttribute() {}
  append() {}
  addEventListener() {}
  getContext() {
    const state: Record<string, unknown> = {};
    let [left, top] = [0, 0];
    const calls: Record<string, unknown> = {
      createLinearGradient: () => ({ addColorStop: (_: number, color: string) => this.colors.add(color) }),
      measureText: (text: string) => ({ width: text.length * 20 }),
      clearRect: () => ([this.images, this.texts] = [[], []]),
      translate: (x: number, y: number) => ([left, top] = [left + x, top + y]),
      restore: () => ([left, top] = [0, 0]),
      drawImage: (of: Canvas, x: number, y: number, w: number, high: number) => this.images.push({ of, x: left + x + w / 2, y: top + y + high / 2 }),
      fillText: (text: string, x: number) => this.texts.push({ text, x, alpha: state.globalAlpha as number, color: state.fillStyle }),
    };
    return new Proxy(state, {
      get: (_, key: string) => calls[key] ?? state[key] ?? (() => undefined),
      set: (_, key: string, value) => {
        if (key === 'fillStyle') this.colors.add(value);
        state[key] = value;
        return true;
      },
    });
  }
}

let canvases: Canvas[] = [];
let measure = () => {};
beforeAll(() => {
  const createElement = () => canvases[canvases.push(new Canvas()) - 1];
  vi.stubGlobal('document', { createElement, fonts: { ready: new Promise(() => {}) } });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('ResizeObserver', function (this: object, layout: () => void) {
    measure = layout;
    Object.assign(this, { observe() {}, disconnect() {} });
  });
});
afterAll(() => vi.unstubAllGlobals());

function open(bar: string, options: Partial<Parameters<typeof strumLane>[1]> = {}) {
  canvases = [];
  const lane = strumLane(strumChart(bar, 4, ['Em', 'G7']).notes, { meter: 4, ...options });
  const board = canvases[0]!;
  measure();
  const kind = ({ colors }: Canvas) => (colors.has('#c2481c') ? 'pick' : colors.has('#14262c') ? 'silent pick' : colors.has('#33262a') ? 'missed' : colors.has('#fffaf0') ? 'heard' : 'due');
  const drawn = () => board.images.map((i) => ({ kind: kind(i.of), x: i.x, y: i.y }));
  const strokes = () => drawn().filter((d) => !d.kind.endsWith('pick'));
  return {
    lane,
    drawn,
    strokes,
    texts: (text: string) => board.texts.filter((t) => t.text === text),
    lit: () => board.texts.filter((t) => t.color === '#ffb04a' && t.alpha > 0).map((t) => [t.text, t.alpha]),
    /** How far the pick is below the middle of the strings. */
    pick: () => drawn().find((d) => d.kind === 'pick')!.y - strokes()[0]!.y,
  };
}

describe('the strip on a phone', () => {
  it('has the pick under the strokes', () => {
    const { lane, drawn } = open('dudududu');
    lane.update(0.016, 0);
    expect(drawn().slice(0, 3).map((d) => d.kind)).toEqual(['silent pick', 'pick', 'due']);
  });

  it('waits before the stroke with the pick and goes through when it is heard', () => {
    const { lane, pick } = open('dudududu', { waits: true });
    for (let i = 0; i < 60; i++) lane.update(1 / 60, 0);
    expect(pick()).toBeLessThan(-50);
    lane.hit(0, 1);
    for (let i = 0; i < 12; i++) lane.update(1 / 60, i / 60);
    expect(pick()).toBeGreaterThan(0);
    // The next one goes up.
    for (let i = 0; i < 60; i++) lane.update(1 / 60, 0.5);
    expect(pick()).toBeGreaterThan(50);
  });

  it('swings with the beats of a recording', () => {
    const { lane, pick } = open('d.......', { pulses: [0, 1.25, 2.5, 3.25, 4, 5, 6, 7].map((beat) => ({ beat, strong: beat % 4 === 0 })) });
    for (const beat of [0, 1.25, 2.5, 3.25, 4]) {
      lane.update(0.016, beat);
      expect(pick()).toBeCloseTo(0, 6);
    }
  });

  it('shows a hit at once and for good, and a miss while it can still be seen', () => {
    const { lane, strokes } = open('dudududu');
    lane.hit(2, 1);
    lane.miss(0);
    for (const seconds of [0.016, 1]) {
      lane.update(seconds, 1.2);
      expect(strokes().find((s) => s.kind === 'missed')!.x).toBeGreaterThan(60);
      expect(strokes().some((s) => s.kind === 'heard')).toBe(true);
    }
  });

  it('forgets both when the music starts over', () => {
    const { lane, strokes } = open('dudududu');
    lane.hit(0, 1);
    lane.miss(1);
    lane.update(1, 3);
    lane.update(1, -1);
    expect(new Set(strokes().map((s) => s.kind))).toEqual(new Set(['due']));
  });

  it('has the chord in force at the line, brighter than the others', () => {
    const { lane, texts } = open('dudududu');
    lane.update(0.016, 2);
    expect(texts('Em')[0]).toMatchObject({ x: LINE, alpha: 1 });
    expect(texts('G7')[0]!.alpha).toBeLessThan(0.7);
    lane.update(0.016, 4.5);
    expect(texts('G7')[0]).toMatchObject({ x: LINE, alpha: 1 });
    expect(texts('Em')[0]!.alpha).toBeLessThan(0.7);
  });

  it('tells the thin string from the thick one', () => {
    const { lane, texts } = open('dddd');
    lane.update(0.016, 0);
    expect([texts('E').length, texts('e').length]).toEqual([1, 1]);
  });

  it('counts the parts of a beat also in sixteenths', () => {
    const { lane, texts } = open('d.dud.dud.dud.du');
    lane.update(0.016, 1);
    for (const part of ['e', '&', 'a']) expect(texts(part).length).toBeGreaterThan(2);
  });

  it('lights the count at the line in full, and no other', () => {
    for (const bar of ['dddd', 'dudududu', 'd.dud.dud.dud.du']) {
      const { lane, lit } = open(bar);
      lane.update(0.016, 1);
      expect(lit()).toEqual([['2', 1]]);
    }
  });
});

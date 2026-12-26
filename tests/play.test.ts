import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AudioEngine } from '../src/audio/engine';
import { parseChart } from '../src/course/chart';
import { Session } from '../src/game/session';
import type { Stage } from '../src/scene/stage';
import { midiToFreq } from '../src/music';
import { play, type Piece } from '../src/ui/play';

/** As much of an element as a game touches. */
class Element {
  textContent = '';
  className = '';
  hidden = false;
  inert = false;
  style = {};
  dataset = {};
  classList = { contains: () => false, remove: () => {} };
  parent: Element | null = null;
  children: Element[] = [];
  constructor(readonly tag: string, readonly press?: () => void) {}
  append(...all: unknown[]) {
    for (const child of all) if (child instanceof Element) this.children.push(Object.assign(child, { parent: this }));
  }
  replaceChildren(...all: unknown[]) {
    this.children = [];
    this.append(...all);
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
  }
  replaceWith(...all: Element[]) {
    this.parent!.children = this.parent!.children.flatMap((c) => (c === this ? all : [c]));
  }
  querySelector(what: string): Element | null {
    return this.children.reduce<Element | null>((found, c) => found ?? (c.tag === what || `.${c.className}` === what ? c : c.querySelector(what)), null);
  }
  focus() {}
}
let shown: Element[] = [];
const labels = (e: Element): string[] => [...(e.press ? [e.textContent] : []), ...e.children.flatMap(labels)];

vi.mock('../src/ui/dom', () => {
  const h = (tag: string, props: { class?: string }, ...children: unknown[]) => {
    const e = new Element(tag);
    e.className = props?.class ?? '';
    e.textContent = children.filter((c) => typeof c === 'string').join('');
    e.append(...children);
    shown.push(e);
    return e;
  };
  const button = (label: string, press: () => void, kind = 'plain') => Object.assign(new Element('button', press), { textContent: label, className: kind });
  return { h, button };
});
vi.mock('../src/ui/neck', () => ({ NeckDiagram: class { element = null; show() {} } }));
vi.mock('../src/ui/preview', () => ({ clearPreview: () => {} }));

const page = { hidden: false, addEventListener: () => {}, removeEventListener: () => {} };
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', page);
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('removeEventListener', () => {});
  vi.stubGlobal('navigator', {});
});
afterEach(() => {
  page.hidden = false;
  shown = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A game at 60 beats a minute, with everything that sounds written down. */
function game(more: Partial<Piece> = {}) {
  const ui = new Element('main');
  const clicks: { at: number; accent: boolean }[] = [];
  const tapes: { at: number; skip: number }[] = [];
  const ctx = { state: 'running', resume: async () => void (ctx.state = 'running') };
  let answer = () => {};
  const audio = {
    ctx, now: 0, outputDelay: 0, roundTrip: 0.02, micReady: true, needsSoundCheck: false, onSpeakers: true,
    plucks: new Set<(p: object) => void>(), strums: new Set(), frames: new Set<(f: object) => void>(),
    soundCheck: () => new Promise<void>((resolve) => (answer = () => { audio.needsSoundCheck = false; resolve(); })),
    track: () => ({ stop: () => {}, band: () => {}, click: (at: number, accent: boolean) => clicks.push({ at, accent }), recording: (_: unknown, at: number, skip: number) => tapes.push({ at: at + skip, skip }) }),
  };
  const stage = { onFrame: (_: number) => 0, setShot: () => {}, world: {}, highway: { load: () => {}, show: () => {}, hit: () => {}, miss: () => {} } };
  const chart = parseChart('E4 E4 E4 E4 | E4 E4 E4 E4 | E4 E4 E4 E4 | E4 E4 E4 E4', { meter: 4 });
  const outcome = play(ui as unknown as HTMLElement, stage as unknown as Stage, audio as unknown as AudioEngine, { title: 'X', mode: 'beat', chart, bpm: 60, ...more }, { demo: false });
  const count = shown.find((e) => e.className === 'count')!;
  /** Plays on and returns where the strip stood and what was counted on the way. */
  const go = (seconds: number) => {
    const way: { beat: number; count: string }[] = [];
    for (let i = 0; i < seconds * 50; i++) {
      audio.now += 0.02;
      way.push({ beat: stage.onFrame(0.02), count: count.textContent });
    }
    return way;
  };
  const press = async (label: string) => {
    const find = (e: Element): Element | undefined => (e.textContent === label && e.press ? e : e.children.map(find).find(Boolean));
    find(ui)!.press!();
    await vi.advanceTimersByTimeAsync(0);
  };
  const menu = () => ui.querySelector('.veil');
  return { ui, audio, ctx, clicks, tapes, outcome, go, press, menu, heard: () => { answer(); return vi.advanceTimersByTimeAsync(0); } };
}
const counted = (way: { count: string }[]) => way.map((w) => w.count).filter((c, i, all) => c && c !== all[i - 1]).join('');

it('counts the bar that the music comes back into, with the strip where it will go on', async () => {
  const { go, press, clicks } = game();
  expect(counted(go(4.9 + 5.8))).toBe('1234');
  await press('Pause');
  clicks.length = 0;
  await press('Keep playing');
  const way = go(4.8);
  // It stopped in the second beat of a bar.
  expect(counted(way)).toBe('2341');
  expect(clicks.slice(0, 5).map((c) => c.accent)).toEqual([false, false, false, true, false]);
  expect(new Set(way.map((w) => w.beat))).toEqual(new Set([5]));
  expect(go(0.3).at(-1)!.beat).toBeGreaterThan(5);
});

it('goes on at a beat of the recording, not beside it', async () => {
  // The band drags: the sixth beat comes 0.4 late.
  const pulses = Array.from({ length: 16 }, (_, i) => ({ beat: i * 1.08, strong: i % 4 === 0 }));
  const { go, press, clicks, tapes } = game({ pulses, recording: {} as AudioBuffer });
  go(4.9 + 5.8);
  await press('Pause');
  clicks.length = 0;
  await press('Keep playing');
  expect(tapes.at(-1)!.skip).toBeCloseTo(5 * 1.08);
  expect(tapes.at(-1)!.at - clicks.at(-1)!.at).toBeCloseTo(1);
  expect(clicks.map((c) => c.accent)).toEqual([false, false, false, true]);
});

it('knows how much later everything arrives with other headphones', async () => {
  const { go, press, audio } = game();
  go(4.9 + 4.5);
  await press('Pause');
  Object.assign(audio, { outputDelay: 0.25, roundTrip: 0.27 });
  await press('Keep playing');
  const pluck = vi.spyOn(Session.prototype, 'pluck').mockImplementation(() => {});
  // On the beat that comes right after the count, as it reaches the microphone.
  const time = audio.now + 0.9 + 4 + 0.27;
  go(6);
  for (const tell of audio.plucks) tell({ time });
  expect(pluck.mock.calls[0]![1]).toBeCloseTo(4);
  pluck.mockRestore();
});

it('does not play on while nobody is looking', async () => {
  const { go, press, audio, menu, heard } = game();
  go(4.9 + 4.5);
  await press('Pause');
  audio.needsSoundCheck = true;
  await press('Keep playing');
  // One can still leave.
  expect(labels(menu()!)).toEqual(['Start over', 'Skip this exercise', 'Back to the lesson']);
  page.hidden = true;
  await heard();
  expect(labels(menu()!)).toContain('Keep playing');
  page.hidden = false;
  await press('Keep playing');
  expect(menu()).toBeNull();
});

it('starts the sound again that the system has stopped', async () => {
  const { go, press, ctx } = game();
  go(5);
  await press('Pause');
  ctx.state = 'suspended';
  await press('Keep playing');
  expect(ctx.state).toBe('running');
});

it('does not count a hammer-on done during the pause', async () => {
  const { go, press, audio, ui } = game({ mode: 'wait', chart: parseChart('3/5 h3/7 2/5 r', { meter: 4, position: 5 }) });
  const session = vi.spyOn(Session.prototype, 'sounding');
  /** The microphone hears one steady note for a while. */
  const ring = (midi: number) => {
    for (let i = 0; i < 5; i++) {
      go(0.02);
      for (const tell of audio.frames) tell({ time: audio.now, freq: midiToFreq(midi), clarity: 1, ownShare: 0, level: -20, ownLevel: -120, notes: [] });
    }
  };
  ring(60);
  expect(ui.querySelector('.veil')).toBeNull();
  await press('Pause');
  ring(62);
  session.mockClear();
  await press('Keep playing');
  ring(62);
  expect(session).not.toHaveBeenCalled();
  ring(60);
  ring(62);
  expect(session.mock.calls.map(([midi]) => midi)).toContain(62);
  session.mockRestore();
});

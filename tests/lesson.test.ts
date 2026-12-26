import { beforeEach, expect, it, vi } from 'vitest';
import type { AudioEngine } from '../src/audio/engine';
import type { Lesson } from '../src/course/module1';
import type { SessionResult } from '../src/game/session';
import { saved } from '../src/progress';
import type { Stage } from '../src/scene/stage';
import { LessonRunner } from '../src/ui/lesson';
import { play } from '../src/ui/play';

/** What the cards said, and the buttons on the last one. */
const shown: string[] = [];
let buttons: Record<string, () => void> = {};

vi.mock('../src/ui/play', () => ({ play: vi.fn() }));
vi.mock('../src/ui/preview', () => ({ besideCard: () => {}, cardShift: () => 0, windowTurned: () => {}, clearPreview: () => {}, showPreview: () => {} }));
vi.mock('../src/ui/dom', () => {
  const h = (tag: string, _: object, ...children: unknown[]) => {
    if (tag === 'h2' || tag === 'dt') shown.push(String(children[0]));
    return { append: () => {}, focus: () => {} };
  };
  const button = (label: string, press: () => void) => void (buttons[label] = press);
  return { h, button, flames: (n: number) => void shown.push(`${n} flames`) };
});

const lesson: Lesson = { id: 'x', name: 'X', summary: '', steps: [{ kind: 'play', title: 'One', text: [], mode: 'beat', bpm: 90, chart: 'E4 E4 E4 E4' }] };
const heard = (rated: boolean): SessionResult => ({ total: 4, unheard: rated ? 1 : 5, rated, hits: 4, accuracy: 1, score: 400, bestStreak: 4, stars: 3, tendency: null });

/** Plays the lesson, once for every result, and goes on after the last. */
async function run(...results: SessionResult[]) {
  const pick = async (label: string) => {
    await vi.waitFor(() => expect(buttons[label]).toBeDefined());
    const press = buttons[label]!;
    buttons = {};
    press();
  };
  for (const r of results) vi.mocked(play).mockResolvedValueOnce(r);
  const stage = { onFrame: null, setShot: () => {}, guitar: { show: () => {} } } as unknown as Stage;
  const audio = { micReady: true, needsSoundCheck: false } as AudioEngine;
  const outcome = new LessonRunner({ replaceChildren: () => {} } as unknown as HTMLElement, stage, audio, lesson, 1, { straight: 'play' }).run();
  for (let i = 1; i < results.length; i++) await pick('Play again');
  await pick('Continue');
  return outcome;
}

beforeEach(() => {
  vi.stubGlobal('innerWidth', 500);
  shown.length = 0;
  buttons = {};
  saved.stars = {};
});

it('gives no flames and lights no lantern when the computer was too busy to hear', async () => {
  expect(await run(heard(false))).toBe('skipped');
  expect(shown).toEqual(['This one does not count']);
  expect(saved.stars).toEqual({});
});

it('keeps what was earned before or after such a run', async () => {
  expect(await run(heard(true), heard(false))).toBe(3);
  expect(await run(heard(false), heard(true))).toBe(3);
  expect(shown.filter((x) => x === '3 flames')).toHaveLength(2);
  expect(saved.stars).toEqual({ x: 3 });
});

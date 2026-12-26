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
  const h = (tag: string, props: { class?: string; on?: { click: () => void } }, ...children: unknown[]) => {
    if (tag === 'h2' || tag === 'dt') shown.push(String(children[0]));
    if (props?.class === 'link') buttons[String(children[0])] = props.on!.click;
    return { append: () => {}, focus: () => {} };
  };
  const button = (label: string, press: () => void) => void (buttons[label] = press);
  return { h, button, flames: (n: number) => void shown.push(`${n} flames`) };
});

const lesson: Lesson = { id: 'x', name: 'X', summary: '', steps: [{ kind: 'play', title: 'One', text: [], mode: 'beat', bpm: 90, chart: 'E4 E4 E4 E4' }] };
const heard = (rated: boolean): SessionResult => ({ total: 4, unheard: rated ? 1 : 5, rated, hits: 4, accuracy: 1, score: 400, bestStreak: 4, stars: 3, tendency: null });

const pick = async (label: string) => {
  await vi.waitFor(() => expect(buttons[label]).toBeDefined());
  const press = buttons[label]!;
  buttons = {};
  press();
};

function start(audio: Partial<AudioEngine>, straight?: 'play' | 'listen') {
  const stage = { onFrame: null, setShot: () => {}, guitar: { show: () => {} } } as unknown as Stage;
  return new LessonRunner({ replaceChildren: () => {} } as unknown as HTMLElement, stage, audio as AudioEngine, lesson, 1, { straight }).run();
}

/** Plays the lesson, once for every result, and leaves after the last. */
async function run(results: SessionResult[], leave = 'Continue') {
  for (const r of results) vi.mocked(play).mockResolvedValueOnce(r);
  const outcome = start({ micReady: true, needsSoundCheck: false }, 'play');
  for (let i = 1; i < results.length; i++) await pick('Play again');
  await pick(leave);
  return outcome;
}

/** A room and a microphone that can change. Notes in `done` what is asked of them. */
function room() {
  const done: string[] = [];
  const audio = {
    micReady: false,
    needsSoundCheck: true,
    openMic: async () => {
      done.push('open');
      Object.assign(audio, { micReady: true, needsSoundCheck: true });
    },
    soundCheck: async () => {
      done.push('check');
      audio.needsSoundCheck = false;
      return { leaks: false, delay: 0, removed: 0 };
    },
  };
  vi.mocked(play).mockImplementation(async (_ui, _stage, _audio, _piece, { demo }) => {
    done.push(demo ? 'listen' : 'play');
    return demo ? 'quit' : heard(true);
  });
  return { audio, done };
}

beforeEach(() => {
  vi.stubGlobal('innerWidth', 500);
  vi.mocked(play).mockReset();
  shown.length = 0;
  buttons = {};
  saved.stars = {};
});

it('gives no flames and lights no lantern when the computer was too busy to hear', async () => {
  expect(await run([heard(false)])).toBe('skipped');
  expect(shown).toEqual(['This one does not count']);
  expect(saved.stars).toEqual({});
});

it('keeps what was earned before or after such a run', async () => {
  expect(await run([heard(true), heard(false)])).toBe(3);
  expect(await run([heard(false), heard(true)])).toBe(3);
  expect(shown.filter((x) => x === '3 flames')).toHaveLength(2);
  expect(saved.stars).toEqual({ x: 3 });
});

it('keeps what was earned when the player leaves from the last result', async () => {
  expect(await run([heard(true)], 'All lessons')).toBe('left');
  expect(saved.stars).toEqual({ x: 3 });
});

it('gives no flames for a run without a single note, and one for notes that took a second try', async () => {
  const none = { ...heard(true), hits: 0, accuracy: 0, score: 0, stars: 0 as const };
  expect(await run([none])).toBe('skipped');
  expect(await run([none], 'All lessons')).toBe('left');
  expect(saved.stars).toEqual({});
  expect(await run([{ ...none, hits: 4, score: 200 }])).toBe(1);
});

it('opens the microphone and learns the room before every play that needs it, and never to listen', async () => {
  const { audio, done } = room();
  const outcome = start(audio);
  await pick('Listen');
  await pick('Play');
  await pick('Play again');
  await vi.waitFor(() => expect(buttons['Play again']).toBeDefined());
  expect(done).toEqual(['listen', 'open', 'check', 'play', 'play']);

  done.length = 0;
  audio.needsSoundCheck = true; // headphones pulled out
  await pick('Play again');
  await vi.waitFor(() => expect(buttons['Play again']).toBeDefined());
  audio.micReady = false; // microphone pulled out
  await pick('Play again');
  await vi.waitFor(() => expect(buttons['Play again']).toBeDefined());
  expect(done).toEqual(['check', 'play', 'open', 'check', 'play']);

  audio.needsSoundCheck = true;
  vi.mocked(play).mockResolvedValueOnce('restart');
  done.length = 0;
  await pick('Play again');
  await vi.waitFor(() => expect(buttons['Play again']).toBeDefined());
  expect(done).toEqual(['check', 'play']);
  await pick('Continue');
  expect(await outcome).toBe(3);
});

it('has a way out while the microphone opens, and nothing starts after that', async () => {
  const { audio, done } = room();
  let answer = () => {};
  audio.openMic = () => new Promise<void>((resolve) => (answer = resolve));
  const outcome = start(audio, 'play');
  await vi.waitFor(() => expect(shown).toEqual(['One quiet moment']));
  await pick('All lessons');
  expect(await outcome).toBe('left');
  audio.micReady = true;
  answer();
  await new Promise((later) => setTimeout(later, 20));
  expect(done).toEqual([]);
  expect(shown).toEqual(['One quiet moment']);
});

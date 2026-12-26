import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DetectorEvent, SoundCheck } from '../src/audio/detector';
import { renderPluck } from '../src/audio/pluck';
import { renderSoundCheck } from '../src/audio/sounds';

const SR = 48000;
type Said = DetectorEvent | { type: 'checked'; result: SoundCheck };

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Runs the worker. `turn` tells when it gets round to the sound of a moment, `check` when a sound check begins and ends. */
async function work(mic: Float32Array, turn: (time: number) => number, own = new Float32Array(mic.length), check: number[] = [], stamped = true) {
  const said: Said[] = [];
  const worker = { postMessage: (e: Said) => said.push(e), onmessage: (_: unknown) => {} };
  vi.stubGlobal('self', worker);
  vi.resetModules();
  await import('../src/audio/detector.worker');
  const port = { onmessage: (_: unknown) => {} };
  worker.onmessage({ data: { type: 'start', sampleRate: SR, outputDelay: 0, port } });
  for (let i = 0; i + 512 <= mic.length; i += 512) {
    const sent = (i + 512) / SR;
    const now = Math.max(sent, turn(sent));
    // Messages from the page overtake the sound.
    while (check[0]! <= now) {
      const phase = check.length === 2 ? 'begin' : 'end';
      worker.onmessage({ data: { type: 'check', phase, sent: 1e6 + 1000 * check.shift()! } });
    }
    vi.setSystemTime(1e6 + 1000 * now);
    port.onmessage({ data: { mic: mic.slice(i, i + 512), own: own.slice(i, i + 512), start: i, ...(stamped ? { sent: 1e6 + 1000 * sent } : {}) } });
  }
  const strokes = [...new Set(said.flatMap((e) => (e.type === 'pluck' && !e.faint ? [e.time.toFixed(1)] : [])))];
  return { said, strokes };
}

/** A chord that rings on, and the same single note after 3, 5 and 9 seconds. */
function music() {
  const mic = new Float32Array(10 * SR).map((_, i) => ((i * 7919) % 101) * 1e-6);
  const add = (midi: number, at: number, seconds: number) => renderPluck(midi, SR, seconds, { seed: midi }).forEach((v, i) => at * SR + i < mic.length && (mic[at * SR + i]! += 0.2 * v));
  [48, 52, 55, 60, 64].forEach((midi) => add(midi, 1, 9));
  for (const at of [3, 5, 9]) add(67, at, 1);
  return mic;
}

it('makes up for a standstill when it is fast enough', async () => {
  const { strokes } = await work(music(), (t) => (t < 2 ? t : 7 + (t - 2) / 4));
  expect(strokes).toEqual(['1.0', '3.0', '5.0', '9.0']);
});

it('passes over what is waiting when it is too slow, without taking the ringing chord for a new one', async () => {
  // A second late after two seconds of sound, and three seconds later the queue is emptied.
  const { said, strokes } = await work(music(), (t) => (t < 4.2 ? t * 1.5 : 6.3));
  expect(strokes).toEqual(['1.0', '3.0', '9.0']);
  const frames = said.flatMap((e) => (e.type === 'frame' ? [e.time] : []));
  expect(frames.some((t) => t > 4.1 && t < 6.1)).toBe(false);
  expect(frames.at(-1)).toBeGreaterThan(9.9);
});

it('hears everything through a worklet that does not say when it sent the sound', async () => {
  const { strokes } = await work(music(), (t) => t, undefined, [], false);
  expect(strokes).toEqual(['1.0', '3.0', '5.0', '9.0']);
});

it('learns the whole sound check even when it hears it late', async () => {
  const own = new Float32Array(3 * SR);
  own.set(renderSoundCheck(SR), 0.2 * SR);
  const mic = own.map((_, i) => 0.3 * (own[i - 2000] ?? 0));
  const { said } = await work(mic, (t) => t + 1.9, own, [0.1, 2.2]);
  const result = said.flatMap((e) => (e.type === 'checked' ? [e.result] : []));
  expect(result).toHaveLength(1);
  expect(result[0]!.removed).toBeGreaterThan(20);
  expect(result[0]!.delay).toBeCloseTo(2000 / SR, 2);
});

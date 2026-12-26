import { expect, it, vi } from 'vitest';
import type { SoundCheck } from '../src/audio/detector';
import { AudioEngine } from '../src/audio/engine';

it('gives one answer to two sound checks at once', async () => {
  vi.useFakeTimers();
  const said: string[] = [];
  const answer: SoundCheck = { leaks: true, delay: 0.05, removed: 40 };
  const mic: { checked?: (result: SoundCheck) => void; worker: object } = {
    worker: {
      postMessage: ({ phase }: { phase: string }) => {
        said.push(phase);
        if (phase === 'end') mic.checked!(answer);
      },
    },
  };
  const source = { connect: () => {}, start: () => {} };
  const ctx = { sampleRate: 8000, currentTime: 0, outputLatency: 0.01, createBuffer: () => ({ copyToChannel: () => {} }), createBufferSource: () => source };
  // The parts of the engine that a sound check needs.
  const engine: AudioEngine = Object.assign(Object.create(AudioEngine.prototype), { ctx, mic, room: null, roomChanged: false });

  const both = [engine.soundCheck()];
  await vi.advanceTimersByTimeAsync(700);
  both.push(engine.soundCheck());
  await vi.advanceTimersByTimeAsync(8000);
  expect(await Promise.all(both)).toEqual([answer, answer]);
  expect(said).toEqual(['begin', 'end']);
  expect(engine.needsSoundCheck).toBe(false);
  vi.useRealTimers();
});

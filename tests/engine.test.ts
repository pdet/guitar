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

it('listens again when headphones are plugged in during a sound check', async () => {
  vi.useFakeTimers();
  let label = 'Speakers';
  vi.stubGlobal('navigator', { mediaDevices: { enumerateDevices: async () => [{ kind: 'audiooutput', deviceId: 'default', label }] } });
  let checks = 0;
  const mic: { checked?: (result: SoundCheck) => void; worker: object } = {
    worker: { postMessage: ({ phase }: { phase: string }) => phase === 'end' && (checks++, mic.checked!({ leaks: false, delay: 0, removed: 0 })) },
  };
  const ctx = { sampleRate: 8000, currentTime: 0, outputLatency: 0.01, createBuffer: () => ({ copyToChannel: () => {} }), createBufferSource: () => ({ connect: () => {}, start: () => {} }) };
  const engine: AudioEngine = Object.assign(Object.create(AudioEngine.prototype), { ctx, mic, room: null, roomChanged: false });
  const check = engine.soundCheck();
  await vi.advanceTimersByTimeAsync(700);
  label = 'Headphones';
  await vi.advanceTimersByTimeAsync(8000);
  await check;
  expect(checks).toBe(2);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

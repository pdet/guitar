import { expect, test } from 'vitest';
import { Detector, pitchHeld } from '../src/audio/detector';
import { MODULES } from '../src/course/modules';
import { Session } from '../src/game/session';
import { pieceOf } from '../src/ui/lesson';

const RATE = 48000;

/** A piece full of hammer-ons, pull-offs and slides while nobody plays: the microphone hears the room only. */
test.each([
  ['hiss', 1, 1],
  ['rumble', 0.03, 8],
])('a quiet room (%s) earns nothing', (_, smooth, gain) => {
  const step = MODULES.flatMap((m) => m.lessons.flatMap((l) => l.steps)).find((s) => s.kind === 'play' && s.title === 'Ember Blues');
  const { chart, bpm } = pieceOf(step as Parameters<typeof pieceOf>[0]);
  const zero = (4 * 60) / bpm;
  const session = new Session(chart, 'beat', bpm, { hit() {}, miss() {}, wrong() {}, finish() {} });
  const detector = new Detector(RATE);
  const block = new Float32Array(1024);
  let seed = 7;
  let sound = 0;
  for (let i = 0; i < 40 * RATE; i += 1024) {
    for (let k = 0; k < 1024; k++) {
      seed = (seed * 16807) % 2147483647;
      sound += smooth * (0.003 * (seed / 2147483647 - 0.5) - sound);
      block[k] = i < RATE / 4 ? 0 : gain * sound; // microphones start with a moment of nothing
    }
    session.seek(i / RATE - zero, 0.06);
    for (const e of detector.push(block, i)) {
      if (e.type === 'pluck') session.pluck(e, e.time - zero);
      else if (e.type === 'strum') session.strum(e, e.time - zero);
      else {
        const held = pitchHeld(e);
        if (held) session.sounding(held.midi, held.time - zero);
        session.listen(e, zero);
      }
    }
  }
  expect(session.result().hits).toBe(0);
});

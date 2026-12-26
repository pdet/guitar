import { expect, it } from 'vitest';
import { hann, Tones } from '../src/audio/tones';

const RATE = 24000;
const FREQS = [82.4, 110, 220, 330, 440, 880, 1320, 110, 1760];

/** One tone by itself, the way the method is usually written. */
function alone(x: Float32Array, freq: number) {
  const c = 2 * Math.cos((2 * Math.PI * freq) / RATE);
  let s = 0;
  let t = 0;
  for (const v of x) [s, t] = [v + c * s - t, s];
  return Math.sqrt(Math.max(0, s * s + t * t - c * s * t)) / x.length;
}

it.each([1080, 1081])('measures many tones in %i samples exactly as one by one', (size) => {
  const x = Float32Array.from({ length: size }, (_, i) => 0.4 * Math.sin((2 * Math.PI * 440 * i) / RATE) + 0.1 * Math.sin(i * i));
  const tones = new Tones(FREQS, RATE);
  // What a longer sound leaves behind must not matter.
  tones.in(new Float32Array(2000).fill(1));
  const strength = tones.in(x);
  expect(FREQS.map(strength)).toEqual(FREQS.map((f) => alone(hann(x), f)));
  expect(strength(440)).toBeCloseTo(0.1, 2);
});

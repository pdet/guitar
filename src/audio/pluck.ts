import { midiToFreq } from '../music';

/**
 * Plucked-string synthesis (extended Karplus-Strong). Used for "listen first"
 * playback, tuner reference tones, and as a test signal for the detector.
 */
export function renderPluck(
  midi: number,
  sampleRate: number,
  seconds: number,
  { velocity = 0.8, brightness = 0.5, seed = 1 } = {},
): Float32Array {
  const out = new Float32Array(Math.floor(seconds * sampleRate));
  const freq = midiToFreq(midi);
  const period = sampleRate / freq;

  // The two-point averaging filter adds `damp` samples of delay; an all-pass covers the fraction.
  const damp = 0.5 - 0.32 * brightness;
  const loop = period - damp;
  let whole = Math.floor(loop);
  let frac = loop - whole;
  if (frac < 0.1) {
    whole -= 1;
    frac += 1;
  }
  const ap = (1 - frac) / (1 + frac);
  const line = new Float32Array(whole);

  // Excitation: a smoothed noise burst, comb-filtered for the pluck position.
  let s = (seed * 7919 + midi * 104729) >>> 0 || 1;
  const rand = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return (s / 0xffffffff) * 2 - 1;
  };
  const burst = new Float32Array(whole);
  let lp = 0;
  const soft = 0.25 + 0.5 * brightness * velocity;
  for (let i = 0; i < whole; i++) {
    lp += soft * (rand() - lp);
    burst[i] = lp;
  }
  const pick = Math.max(1, Math.round(whole * 0.18));
  let mean = 0;
  for (let i = 0; i < whole; i++) {
    line[i] = burst[i]! - 0.85 * burst[(i - pick + whole) % whole]!;
    mean += line[i]!;
  }
  mean /= whole;
  let peak = 1e-6;
  for (let i = 0; i < whole; i++) {
    line[i]! -= mean;
    peak = Math.max(peak, Math.abs(line[i]!));
  }
  for (let i = 0; i < whole; i++) line[i]! *= velocity / peak;

  const t60 = 5.2 * (110 / freq) ** 0.45;
  const loss = 10 ** (-3 / (freq * t60));
  let p = 0;
  let prev = 0;
  let apX = 0;
  let apY = 0;
  for (let i = 0; i < out.length; i++) {
    const y = line[p]!;
    out[i] = y;
    const filtered = loss * ((1 - damp) * y + damp * prev);
    prev = y;
    const a = ap * filtered + apX - ap * apY;
    apX = filtered;
    apY = a;
    line[p] = a;
    p = p + 1 === whole ? 0 : p + 1;
  }
  // Short fade so truncated notes never click.
  const fade = Math.min(out.length, Math.floor(0.05 * sampleRate));
  for (let i = 0; i < fade; i++) out[out.length - 1 - i]! *= i / fade;
  return out;
}

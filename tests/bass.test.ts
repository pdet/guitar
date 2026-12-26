import { describe, expect, it } from 'vitest';
import { Detector } from '../src/audio/detector';
import { renderPluck } from '../src/audio/pluck';
import { parseChart, type Chart, type ChartNote } from '../src/course/chart';
import { Session } from '../src/game/session';
import { OPEN_MIDI, type StringNo } from '../src/music';

const SR = 48000;
const LEAD = 0.5;
const events = { hit() {}, miss() {}, wrong() {}, finish() {} };

type Played = { string: StringNo; fret: number }[] | null;

/** Every string rings until it is struck again. `instead` says what is played where a bass note is due. */
function perform(chart: Chart, bpm: number, instead: (n: ChartNote) => Played) {
  const seconds = LEAD + (chart.beats * 60) / bpm + 1;
  const out = new Float32Array(Math.ceil(seconds * SR));
  let s = 12345;
  for (let i = 0; i < out.length; i++) out[i] = (((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1) * 0.0008;
  const strikes = chart.notes.flatMap((n) => {
    const at = LEAD + (n.beat * 60) / bpm;
    return (n.tones ? n.shape! : (instead(n) ?? [])).map((p, i) => ({ string: p.string, midi: OPEN_MIDI[p.string] + p.fret, at: at + i * 0.01, level: n.tones ? 0.12 : 0.14 }));
  });
  strikes.forEach((p, i) => {
    const stop = strikes.slice(i + 1).find((t) => t.string === p.string)?.at ?? seconds;
    const x = renderPluck(p.midi, SR, 2.5, { seed: p.midi + i });
    const from = Math.floor(p.at * SR);
    const length = Math.min(x.length, Math.floor((stop - p.at) * SR), out.length - from);
    for (let k = 0; k < length; k++) out[from + k]! += x[k]! * p.level;
  });
  return out;
}

function listen(chart: Chart, mode: 'beat' | 'wait', bpm: number, sound: Float32Array) {
  const session = new Session(chart, mode, bpm, events);
  const d = new Detector(SR);
  for (let i = 0; i + 1024 <= sound.length; i += 1024) {
    if (mode === 'beat') session.seek(i / SR - LEAD, 0);
    else session.advance(1024 / SR);
    for (const e of d.push(sound.subarray(i, i + 1024), i)) {
      if (e.type === 'strum') session.strum(e, e.time - LEAD);
      else if (e.type === 'pluck') session.pluck(e, e.time - LEAD);
    }
  }
  return session;
}

describe('a bass note under a ringing chord', { timeout: 30_000 }, () => {
  const BPM = 100;
  const chart = parseChart('{G} s6 [G] s4 [G] | {C} s5 [C] s4 [C] | {D} s4 [D] 5/0 [D] | {Am} s5 [Am] s4 [Am] | {G} s6 [G] s4 [G]');
  const credited = (instead: (n: ChartNote) => Played) => {
    const hit = listen(chart, 'beat', BPM, perform(chart, BPM, instead)).notes.filter((n) => n.state === 'hit');
    return { bass: hit.filter((n) => !n.tones).length, strums: hit.filter((n) => n.tones).length };
  };

  it('is heard although the string already rang with it', () => {
    const { bass, strums } = credited((n) => [n]);
    expect(bass).toBeGreaterThanOrEqual(9);
    expect(strums).toBe(10);
  });

  it('is not credited when it was left out', () => {
    expect(credited(() => null)).toEqual({ bass: 0, strums: 10 });
  });

  it('is not credited when another string or fret was played', () => {
    expect(credited((n) => [n.hold!.at(-2)!]), 'a thin string of the chord').toEqual({ bass: 0, strums: 10 });
    expect(credited((n) => [{ string: n.string, fret: n.fret + 1 }]), 'one fret too high').toEqual({ bass: 0, strums: 10 });
  });

  it('moves note-by-note mode on when played, and only then', () => {
    const two = parseChart('{G} [G] s4 r r');
    const hits = (instead: (n: ChartNote) => Played) => listen(two, 'wait', BPM, perform(two, BPM, instead)).notes.filter((n) => n.state === 'hit').length;
    expect(hits(() => null)).toBe(1);
    expect(hits((n) => [n])).toBe(2);
  });
});

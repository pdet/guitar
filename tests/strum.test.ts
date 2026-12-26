import { describe, expect, it } from 'vitest';
import { Detector, strumHeard, strumMatches, type Strum } from '../src/audio/detector';
import { renderPluck } from '../src/audio/pluck';
import { chordTones } from '../src/audio/strum';
import type { ChartNote } from '../src/course/chart';
import { chordShape } from '../src/course/shapes';
import { Session } from '../src/game/session';
import { strumChart } from '../src/import/arrange';
import { OPEN_MIDI } from '../src/music';

const SR = 48000;

function strum(name: string, up = false): Strum {
  const out = new Float32Array(SR);
  const midis = chordShape(name).map((p) => OPEN_MIDI[p.string] + p.fret);
  (up ? midis.reverse() : midis).forEach((m, i) => {
    const x = renderPluck(m, SR, 0.8, { seed: m });
    const o = Math.floor((0.2 + i * 0.012) * SR);
    for (let k = 0; k < x.length && o + k < out.length; k++) out[o + k]! += x[k]! * 0.12;
  });
  const d = new Detector(SR);
  const events = [];
  for (let i = 0; i + 1024 <= out.length; i += 1024) events.push(...d.push(out.subarray(i, i + 1024), i));
  const last = events.filter((e) => e.type === 'strum' && e.final)[0];
  if (last?.type !== 'strum') throw new Error(`no strum heard for ${name}`);
  return last;
}

describe('chords', () => {
  const open = ['C', 'D', 'E', 'G', 'A', 'Am', 'Dm', 'Em'];

  it.each(open)('recognises %s, strummed down and up, and names it', (name) => {
    for (const up of [false, true]) {
      const s = strum(name, up);
      expect(strumMatches(s, chordTones(name))).toBe(true);
      expect(strumHeard(s)).toBe(name);
    }
  });

  it('does not accept another chord', () => {
    for (const played of open) {
      const s = strum(played);
      for (const wanted of open) if (wanted !== played) expect(strumMatches(s, chordTones(wanted)), `${played} for ${wanted}`).toBe(false);
    }
  });

  it('recognises barre chords, sevenths and power chords', () => {
    for (const name of ['F:barre', 'Bm', 'F#m', 'C#m', 'G7', 'E7', 'B7', 'E5', 'A5', 'G5']) expect(strumMatches(strum(name), chordTones(name.split(':')[0]!)), name).toBe(true);
  });

  it('does not take a chord that rings on for a new stroke, on a guitar slightly out of tune either', () => {
    const cents = [0.08, -0.08, 0.04, -0.04, 0.08, -0.08];
    for (const name of ['Em', 'G', 'Am']) {
      const out = new Float32Array(3 * SR);
      chordShape(name).map((p) => OPEN_MIDI[p.string] + p.fret).forEach((m, i) => {
        const x = renderPluck(m + cents[i]!, SR, 2.5, { seed: i + 1 });
        const o = Math.floor((0.3 + i * 0.012) * SR);
        for (let k = 0; k < x.length; k++) out[o + k]! += x[k]! * 0.12;
      });
      const d = new Detector(SR);
      const again = [];
      for (let i = 0; i + 512 <= out.length; i += 512) again.push(...d.push(out.subarray(i, i + 512), i).filter((e) => e.type === 'strum' && e.time > 0.6 && strumMatches(e, chordTones(name))));
      expect(again, name).toHaveLength(0);
    }
  });

  it('knows chord names', () => {
    expect(chordTones('C')).toEqual([0, 4, 7]);
    expect(chordTones('F#m7')).toEqual([6, 9, 1, 4]);
    expect(chordTones('Bb')).toEqual([10, 2, 5]);
    expect(() => chordTones('H')).toThrow();
  });
});

describe('a strumming pattern', () => {
  const BPM = 130;
  const LEAD = 0.5;
  const chart = strumChart('d.du.udu', 4, ['D', 'G', 'Em', 'A', 'D', 'G']);

  /** Plays the pattern, every string ringing until it is struck again, and counts what the game hears. */
  function play(ups: 'light' | 'left out' | 'knocks') {
    const seconds = LEAD + (chart.beats * 60) / BPM + 1;
    const out = new Float32Array(Math.ceil(seconds * SR));
    const strikes: { string: number; midi: number; at: number; level: number }[] = [];
    const strike = (n: ChartNote) => {
      const at = LEAD + (n.beat * 60) / BPM;
      // Up-strokes catch the four thin strings, and more softly.
      const strings = n.up ? [...n.shape!].reverse().slice(0, 4) : n.shape!;
      strings.forEach((p, i) => strikes.push({ string: p.string, midi: OPEN_MIDI[p.string] + p.fret, at: at + i * 0.01, level: n.up ? 0.085 : 0.12 }));
    };
    for (const n of chart.notes) if (!n.up || ups === 'light') strike(n);
    strikes.forEach((s, i) => {
      const stop = strikes.slice(i + 1).find((t) => t.string === s.string)?.at ?? seconds;
      const x = renderPluck(s.midi, SR, 2, { seed: s.midi });
      const from = Math.floor(s.at * SR);
      const length = Math.min(x.length, Math.floor((stop - s.at) * SR), out.length - from);
      for (let k = 0; k < length; k++) out[from + k]! += x[k]! * s.level;
    });
    // A knuckle on the wood: a short thud with a tick.
    if (ups === 'knocks')
      for (const n of chart.notes) {
        const from = Math.floor((LEAD + (n.beat * 60) / BPM) * SR);
        for (let k = 0; n.up && k < 0.2 * SR; k++) out[from + k]! += 0.1 * Math.sin(k * 0.025) * Math.exp(-k / 1500) + 0.1 * Math.sin(k * k * 0.37) * Math.exp(-k / 150);
      }
    const session = new Session(chart, 'beat', BPM, { hit() {}, miss() {}, wrong() {}, finish() {} });
    const d = new Detector(SR);
    for (let i = 0; i + 1024 <= out.length; i += 1024) {
      session.seek(i / SR - LEAD, 0);
      for (const e of d.push(out.subarray(i, i + 1024), i)) if (e.type === 'strum') session.strum(e, e.time - LEAD);
    }
    const share = (up: boolean) => {
      const notes = session.notes.filter((n) => !!n.up === up);
      return notes.filter((n) => n.state === 'hit').length / notes.length;
    };
    return { down: share(false), up: share(true) };
  }

  it('hears light up-strokes across a ringing chord', () => {
    const { down, up } = play('light');
    expect(down).toBe(1);
    expect(up).toBeGreaterThan(0.8);
  });

  it('does not take a knock for a stroke while the chord rings on', () => {
    const { down, up } = play('knocks');
    expect(down).toBe(1);
    expect(up).toBeLessThan(0.4);
  });

  it('does not credit up-strokes that were left out', () => {
    const { down, up } = play('left out');
    expect(down).toBe(1);
    expect(up).toBe(0);
  });
});
